
import "dotenv/config";
import axios from "axios";
import https from "node:https";

const token = process.env.TMDB_API_KEY;

const client = axios.create({
  baseURL: "https://api.themoviedb.org/3",
  timeout: 20000,
  httpsAgent: new https.Agent({
    keepAlive: false,
    minVersion: "TLSv1.2",
  }),
  headers: {
    Authorization: `Bearer ${token}`,
    accept: "application/json",
    Connection: "close",
  },
});

for (let page = 1; page <= 3; page++) {
  try {
    const response = await client.get("/movie/now_playing", {
      params: { page },
    });

    console.log(
      `Page ${page}: SUCCESS - ${response.data.results.length} movies`
    );
  } catch (error) {
    console.log(
      `Page ${page}: FAILED - ${error.code || error.response?.status || error.message}`
    );
  }

  await new Promise((resolve) => setTimeout(resolve, 2000));
}
