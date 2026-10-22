
const TMDB_BASE_URL = "https://api.themoviedb.org/3";

const MAX_CONCURRENT_REQUESTS = 3;
const REQUEST_TIMEOUT_MS = 15000;
const MAX_RETRIES = 3;
const CACHE_DURATION_MS = 10 * 60 * 1000;
const MAX_CACHE_ENTRIES = 500;

let activeRequests = 0;

const requestQueue = [];
const cache = new Map();
const pendingRequests = new Map();

const sleep = (ms) =>
  new Promise((resolve) => setTimeout(resolve, ms));

const acquireSlot = async () => {
  if (activeRequests < MAX_CONCURRENT_REQUESTS) {
    activeRequests++;
    return;
  }

  await new Promise((resolve) => {
    requestQueue.push(resolve);
  });
};

const releaseSlot = () => {
  const next = requestQueue.shift();

  if (next) {
    next();
  } else {
    activeRequests--;
  }
};

const withRequestSlot = async (callback) => {
  await acquireSlot();

  try {
    return await callback();
  } finally {
    releaseSlot();
  }
};

const isRetryable = (error) => {
  return (
    !error?.status ||
    error.status === 429 ||
    error.status >= 500
  );
};

const requestWithRetries = async (url, token) => {
  let lastError;

  for (let attempt = 1; attempt <= MAX_RETRIES; attempt++) {
    try {
      return await withRequestSlot(async () => {
        const response = await fetch(url, {
          headers: {
            Authorization: `Bearer ${token}`,
            Accept: "application/json",
          },
          signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
        });

        const data = await response.json().catch(() => ({}));

        if (!response.ok) {
          const error = new Error(
            data.status_message ||
              `TMDB returned HTTP ${response.status}`
          );

          error.status = response.status;
          throw error;
        }

        return data;
      });
    } catch (error) {
      lastError = error;

      if (!isRetryable(error) || attempt === MAX_RETRIES) {
        break;
      }

      const delay =
        error.status === 429
          ? 2000 * attempt
          : 700 * 2 ** (attempt - 1);

      await sleep(delay + Math.floor(Math.random() * 300));
    }
  }

  console.warn("TMDB request unavailable:", {
    path: url.pathname,
    status: lastError?.status ?? null,
    code:
      lastError?.cause?.code ||
      lastError?.code ||
      null,
  });

  throw lastError;
};

export const tmdbGet = async (path, params = {}) => {
  const token = process.env.TMDB_API_KEY?.trim();

  if (!token) {
    throw new Error(
      "TMDB_API_KEY is missing from the server environment."
    );
  }

  const normalizedPath = path.startsWith("/")
    ? path
    : `/${path}`;

  const url = new URL(`${TMDB_BASE_URL}${normalizedPath}`);

  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined && value !== null) {
      url.searchParams.set(key, String(value));
    }
  }

  url.searchParams.sort();

  const cacheKey = url.toString();
  const cached = cache.get(cacheKey);

  if (cached && cached.expiresAt > Date.now()) {
    return cached.data;
  }

  if (pendingRequests.has(cacheKey)) {
    return pendingRequests.get(cacheKey);
  }

  const requestPromise = (async () => {
    try {
      const data = await requestWithRetries(url, token);

      if (cache.size >= MAX_CACHE_ENTRIES) {
        const oldestKey = cache.keys().next().value;

        if (oldestKey !== undefined) {
          cache.delete(oldestKey);
        }
      }

      cache.delete(cacheKey);

      cache.set(cacheKey, {
        data,
        expiresAt: Date.now() + CACHE_DURATION_MS,
      });

      return data;
    } catch (error) {
      if (cached && isRetryable(error)) {
        console.warn(
          "Using previous cached TMDB response:",
          url.pathname
        );

        return cached.data;
      }

      throw error;
    }
  })();

  pendingRequests.set(cacheKey, requestPromise);

  try {
    return await requestPromise;
  } finally {
    pendingRequests.delete(cacheKey);
  }
};
