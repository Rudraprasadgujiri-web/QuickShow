

import React, { useEffect, useMemo, useState } from 'react'

import axios from 'axios'

import toast from 'react-hot-toast'

import {

  Film,

  Plus,

  Search,

  Trash2,

  RefreshCw,

  Eye,

  EyeOff,

  LoaderCircle,

  Clapperboard,

  ThumbsUp,

  Star,

} from 'lucide-react'

import { useAppContext } from '../../context/AppContext'



const ManageMovies = () => {

  const { getToken, image_base_url } = useAppContext()



  const [savedMovies, setSavedMovies] = useState([])

  const [discoverMovies, setDiscoverMovies] = useState([])

  const [search, setSearch] = useState('')

  const [activeTab, setActiveTab] = useState('saved')

  const [loading, setLoading] = useState(true)

  const [discoverLoading, setDiscoverLoading] = useState(false)

  const [actionMovie, setActionMovie] = useState('')

  const [refreshing, setRefreshing] = useState(false)

  const [deleteTarget, setDeleteTarget] = useState(null)

  const [deleteConfirmation, setDeleteConfirmation] = useState('')



  const baseURL = import.meta.env.VITE_BASE_URL || ''



  const getAuthConfig = async () => {

    const token = await getToken()



    return {

      headers: {

        Authorization: `Bearer ${token}`,

      },

    }

  }



  const getErrorMessage = (error) => {

    return (

      error?.response?.data?.message ||

      error?.response?.data?.error ||

      error?.message ||

      'Something went wrong. Please try again.'

    )

  }



  // Fetch movies already saved in MongoDB.

  const fetchSavedMovies = async (showLoader = true) => {

    if (showLoader) setLoading(true)



    try {

      const config = await getAuthConfig()

      const { data } = await axios.get(

        `${baseURL}/api/admin/movies`,

        config

      )



      if (data.success) {

        setSavedMovies(data.movies || [])

      } else {

        toast.error(data.message || 'Could not load saved movies')

      }

    } catch (error) {

      console.error('Fetch saved movies error:', error)

      toast.error(getErrorMessage(error))

    } finally {

      if (showLoader) setLoading(false)

    }

  }



  // Fetch movies available from the backend's TMDB integration.

  const fetchDiscoverMovies = async () => {

    setDiscoverLoading(true)



    try {

      const { data } = await axios.get(

        `${baseURL}/api/show/now-playing`

      )



      if (data.success) {

        setDiscoverMovies(data.movies || [])

      } else {

        toast.error(data.message || 'Could not load available movies')

      }

    } catch (error) {

      console.error('Fetch available movies error:', error)

      toast.error(getErrorMessage(error))

    } finally {

      setDiscoverLoading(false)

    }

  }



  useEffect(() => {

    fetchSavedMovies()

    fetchDiscoverMovies()

    // Load initial data once when the page mounts.

    // eslint-disable-next-line react-hooks/exhaustive-deps

  }, [])



  const refreshMovies = async () => {

    setRefreshing(true)

    await Promise.all([

      fetchSavedMovies(false),

      fetchDiscoverMovies(),

    ])

    setRefreshing(false)

  }



  // Add a movie to the local movie database.

  const addMovie = async (movie) => {

    const movieId = movie._id ?? movie.id



    if (!movieId) {

      toast.error('This movie does not have a valid ID')

      return

    }



    setActionMovie(String(movieId))



    try {

      const config = await getAuthConfig()



      const { data } = await axios.post(

        `${baseURL}/api/admin/movies`,

        { movieId: String(movieId) },

        config

      )



      if (data.success) {

        toast.success(data.message || 'Movie added successfully')

        await fetchSavedMovies(false)

        setActiveTab('saved')

      } else {

        toast.error(data.message || 'Could not add movie')

      }

    } catch (error) {

      console.error('Add movie error:', error)

      toast.error(getErrorMessage(error))

    } finally {

      setActionMovie('')

    }

  }



  // Hide a movie without permanently deleting its database record.

  const hideMovie = async (movie) => {

    const movieId = String(movie._id ?? movie.id)



    if (!window.confirm(`Hide "${movie.title}" from the movie listings?`)) {

      return

    }



    setActionMovie(movieId)



    try {

      const config = await getAuthConfig()



      const { data } = await axios.patch(

        `${baseURL}/api/admin/movies/${encodeURIComponent(movieId)}/remove`,

        {},

        config

      )



      if (data.success) {

        toast.success(data.message || 'Movie hidden successfully')

        await fetchSavedMovies(false)

      } else {

        toast.error(data.message || 'Could not hide movie')

      }

    } catch (error) {

      console.error('Hide movie error:', error)

      toast.error(getErrorMessage(error))

    } finally {

      setActionMovie('')

    }

  }



  // Restore a previously hidden movie.

  const restoreMovie = async (movie) => {

    await addMovie(movie)

  }



  // Permanent deletion is limited to movies with no associated shows.

  const deleteMovie = async () => {

    if (!deleteTarget || deleteConfirmation !== 'DELETE') return

    const movieId = String(deleteTarget._id ?? deleteTarget.id)

    setActionMovie(movieId)

    try {

      const config = await getAuthConfig()

      const { data } = await axios.delete(

        `${baseURL}/api/admin/movies/${encodeURIComponent(movieId)}/permanent`,

        config

      )

      if (!data.success) throw new Error(data.message || 'Could not delete movie')

      toast.success(data.message || 'Movie permanently deleted')

      setDeleteTarget(null)

      setDeleteConfirmation('')

      await fetchSavedMovies(false)

    } catch (error) {

      toast.error(getErrorMessage(error))

    } finally {

      setActionMovie('')

    }

  }



  const formatCount = (count) => {

    const value = Number(count)

    if (!Number.isFinite(value) || value < 0) return null

    if (value >= 1000000) return `${(value / 1000000).toFixed(1).replace(/\.0$/, '')}M+`

    if (value >= 1000) return `${(value / 1000).toFixed(1).replace(/\.0$/, '')}K+`

    return String(Math.floor(value))

  }



  const getVoteCount = (movie) => movie.vote_count ?? movie.voteCount



  const getPoster = (movie) => {

    if (movie.poster_path?.startsWith('http')) {

      return movie.poster_path

    }



    if (movie.poster_path && image_base_url) {

      return `${image_base_url}${movie.poster_path}`

    }



    if (movie.posterUrl) return movie.posterUrl



    return ''

  }



  const isSaved = (movie) => {

    const movieId = String(movie._id ?? movie.id)



    return savedMovies.some(

      (saved) => String(saved._id ?? saved.id) === movieId

    )

  }



  const filteredMovies = useMemo(() => {

    const source =

      activeTab === 'discover' ? discoverMovies : savedMovies



    const query = search.trim().toLowerCase()



    return source.filter((movie) => {

      const matchesSearch =

        !query ||

        movie.title?.toLowerCase().includes(query) ||

        movie.original_title?.toLowerCase().includes(query) ||

        movie.original_language?.toLowerCase().includes(query)



      if (activeTab === 'delete') return matchesSearch



      if (activeTab === 'hidden') {

        return matchesSearch && movie.isListed === false

      }



      if (activeTab === 'saved') {

        return matchesSearch && movie.isListed !== false

      }



      return matchesSearch

    })

  }, [activeTab, discoverMovies, savedMovies, search])



  const hiddenCount = savedMovies.filter(

    (movie) => movie.isListed === false

  ).length



  const listedCount = savedMovies.filter(

    (movie) => movie.isListed !== false

  ).length



  const formatDate = (date) => {

    if (!date) return 'Release date unavailable'



    const parsedDate = new Date(date)



    if (Number.isNaN(parsedDate.getTime())) {

      return 'Release date unavailable'

    }



    return parsedDate.toLocaleDateString('en-IN', {

      day: 'numeric',

      month: 'short',

      year: 'numeric',

    })

  }



  const formatRating = (rating) => {

    const value = Number(rating)



    return Number.isFinite(value) ? value.toFixed(1) : 'N/A'

  }



  const tabs = [

    { id: 'saved', label: 'Listed Movies', count: listedCount },

    { id: 'hidden', label: 'Hidden Movies', count: hiddenCount },

    { id: 'discover', label: 'Discover Movies', count: discoverMovies.length },

    { id: 'delete', label: 'Delete Movies', count: savedMovies.length },

  ]



  return (

    <div className="min-h-screen bg-[#09090b] px-4 py-6 text-white sm:px-8 lg:px-10">

      <div className="mx-auto max-w-7xl">



        {/* Page heading */}

        <div className="mb-8 flex flex-col justify-between gap-4 sm:flex-row sm:items-center">

          <div>

            <div className="mb-2 flex items-center gap-2 text-sm text-gray-400">

              <Clapperboard size={17} />

              <span>Admin Dashboard</span>

              <span>/</span>

              <span className="text-white">Manage Movies</span>

            </div>



            <h1 className="text-3xl font-bold sm:text-4xl">

              Manage Movies

            </h1>



            <p className="mt-2 text-sm text-gray-400">

              Add movies to your catalogue and manage movie visibility.

            </p>

          </div>



          <button

            type="button"

            onClick={refreshMovies}

            disabled={refreshing}

            className="inline-flex items-center justify-center gap-2 rounded-lg border border-white/15 px-4 py-2.5 text-sm transition hover:bg-white/10 disabled:opacity-50"

          >

            <RefreshCw

              size={17}

              className={refreshing ? 'animate-spin' : ''}

            />

            Refresh

          </button>

        </div>



        {/* Statistics */}

        <div className="mb-8 grid grid-cols-1 gap-4 sm:grid-cols-3">

          <div className="rounded-xl border border-white/10 bg-[#121216] p-5">

            <div className="mb-3 flex items-center justify-between">

              <p className="text-sm text-gray-400">Listed Movies</p>

              <Film className="text-blue-400" size={22} />

            </div>

            <p className="text-3xl font-bold">{listedCount}</p>

            <p className="mt-1 text-xs text-gray-500">

              Available in the catalogue

            </p>

          </div>



          <div className="rounded-xl border border-white/10 bg-[#121216] p-5">

            <div className="mb-3 flex items-center justify-between">

              <p className="text-sm text-gray-400">Hidden Movies</p>

              <EyeOff className="text-orange-400" size={22} />

            </div>

            <p className="text-3xl font-bold">{hiddenCount}</p>

            <p className="mt-1 text-xs text-gray-500">

              Hidden without permanent deletion

            </p>

          </div>



          <div className="rounded-xl border border-white/10 bg-[#121216] p-5">

            <div className="mb-3 flex items-center justify-between">

              <p className="text-sm text-gray-400">Available to Add</p>

              <Plus className="text-green-400" size={22} />

            </div>

            <p className="text-3xl font-bold">

              {discoverMovies.filter((movie) => !isSaved(movie)).length}

            </p>

            <p className="mt-1 text-xs text-gray-500">

              Movies from the discovery feed

            </p>

          </div>

        </div>



        {/* Tabs and search */}

        <div className="mb-6 flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">

          <div className="flex flex-wrap gap-2">

            {tabs.map((tab) => (

              <button

                type="button"

                key={tab.id}

                onClick={() => {

                  setActiveTab(tab.id)

                  setSearch('')

                }}

                className={`rounded-lg px-4 py-2.5 text-sm transition ${

                  activeTab === tab.id

                    ? 'bg-blue-600 text-white'

                    : 'border border-white/10 bg-white/[0.03] text-gray-400 hover:bg-white/10 hover:text-white'

                }`}

              >

                {tab.label}

                <span className="ml-2 rounded-md bg-black/20 px-1.5 py-0.5 text-xs">

                  {tab.count}

                </span>

              </button>

            ))}

          </div>



          <div className="flex w-full items-center gap-2 rounded-lg border border-white/10 bg-[#121216] px-3 py-2.5 lg:max-w-sm">

            <Search size={18} className="shrink-0 text-gray-400" />

            <input

              type="text"

              value={search}

              onChange={(event) => setSearch(event.target.value)}

              placeholder="Search movies..."

              className="w-full bg-transparent text-sm text-white outline-none placeholder:text-gray-500"

            />

          </div>

        </div>



        {/* Movie list */}

        {loading && activeTab !== 'discover' ? (

          <div className="flex min-h-64 items-center justify-center gap-3 text-gray-400">

            <LoaderCircle className="animate-spin" size={24} />

            Loading movies...

          </div>

        ) : activeTab === 'discover' && discoverLoading ? (

          <div className="flex min-h-64 items-center justify-center gap-3 text-gray-400">

            <LoaderCircle className="animate-spin" size={24} />

            Loading available movies...

          </div>

        ) : filteredMovies.length === 0 ? (

          <div className="flex min-h-64 flex-col items-center justify-center rounded-xl border border-dashed border-white/15 px-4 text-center">

            <Film size={42} className="mb-4 text-gray-600" />

            <h2 className="text-lg font-semibold">No movies found</h2>

            <p className="mt-2 max-w-md text-sm text-gray-500">

              {activeTab === 'hidden'

                ? 'There are no hidden movies matching your search.'

                : activeTab === 'discover'

                  ? 'No movies are available from the discovery feed. Check your backend API.'

                  : 'No listed movies match your search.'}

            </p>

          </div>

        ) : (

          <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 xl:grid-cols-3">

            {filteredMovies.map((movie) => {

              const movieId = String(movie._id ?? movie.id)

              const saved = isSaved(movie)

              const hidden = movie.isListed === false

              const poster = getPoster(movie)

              const busy = actionMovie === movieId



              return (

                <article

                  key={movieId}

                  className="overflow-hidden rounded-xl border border-white/10 bg-[#121216] transition hover:border-white/20"

                >

                  <div className="flex gap-4 p-4">

                    <div className="h-36 w-24 shrink-0 overflow-hidden rounded-lg bg-white/5">

                      {poster ? (

                        <img

                          src={poster}

                          alt={movie.title || 'Movie poster'}

                          loading="lazy"

                          className="h-full w-full object-cover"

                        />

                      ) : (

                        <div className="flex h-full flex-col items-center justify-center gap-2 text-gray-600">

                          <Film size={28} />

                          <span className="text-xs">No poster</span>

                        </div>

                      )}

                    </div>



                    <div className="min-w-0 flex-1">

                      <div className="mb-2 flex flex-wrap items-center gap-2">

                        <span

                          className={`rounded-full px-2 py-1 text-[10px] font-semibold uppercase tracking-wide ${

                            hidden

                              ? 'bg-orange-500/15 text-orange-300'

                              : saved

                                ? 'bg-green-500/15 text-green-300'

                                : 'bg-blue-500/15 text-blue-300'

                          }`}

                        >

                          {hidden

                            ? 'Hidden'

                            : saved

                              ? 'Listed'

                              : 'Discover'}

                        </span>

                      </div>



                      <h2 className="line-clamp-2 text-base font-semibold">

                        {movie.title || movie.original_title || 'Untitled Movie'}

                      </h2>



                      <p className="mt-2 text-xs text-gray-400">

                        {formatDate(

                          movie.release_date || movie.releaseDate

                        )}

                      </p>



                      <p className="mt-2 text-sm text-yellow-400">

                        ★ {formatRating(movie.vote_average ?? movie.voteAverage)}

                        <span className="ml-1 text-xs text-gray-500">

                          / 10

                        </span>

                      </p>



                      <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs">

                        <span className="inline-flex items-center gap-1 text-green-400" title="Demo likes, not real user likes">

                          <ThumbsUp size={14} /> 1K+ likes

                          <span className="text-[10px] text-gray-500">(demo)</span>

                        </span>

                        <span className="inline-flex items-center gap-1 text-rose-400">

                          <Star size={14} /> {formatRating(movie.vote_average ?? movie.voteAverage)}

                        </span>

                        <span className="text-gray-400">

                          {getVoteCount(movie) == null ? 'Votes unavailable' : `${formatCount(getVoteCount(movie))} votes`}

                        </span>

                      </div>



                      {movie.original_language && (

                        <p className="mt-1 text-xs uppercase text-gray-500">

                          Language: {movie.original_language}

                        </p>

                      )}

                    </div>

                  </div>



                  <div className="border-t border-white/10 p-3">

                    {activeTab === 'delete' ? (
                    <button
                      type="button"
                      onClick={() => {
                        setDeleteTarget(movie)
                        setDeleteConfirmation('')
                      }}
                      disabled={Boolean(actionMovie)}
                      className="flex w-full items-center justify-center gap-2 rounded-lg bg-red-600 px-3 py-2.5 text-sm font-medium text-white transition hover:bg-red-700 disabled:opacity-50"
                    >
                      <Trash2 size={16} />
                      Delete Permanently
                    </button>
                  ) : activeTab === 'discover' ? (

                      saved ? (

                        <button

                          type="button"

                          disabled

                          className="flex w-full items-center justify-center gap-2 rounded-lg bg-white/5 px-3 py-2.5 text-sm text-gray-400"

                        >

                          <Film size={16} />

                          Already in catalogue

                        </button>

                      ) : (

                        <button

                          type="button"

                          onClick={() => addMovie(movie)}

                          disabled={Boolean(actionMovie)}

                          className="flex w-full items-center justify-center gap-2 rounded-lg bg-blue-600 px-3 py-2.5 text-sm font-medium transition hover:bg-blue-500 disabled:cursor-not-allowed disabled:opacity-50"

                        >

                          {busy ? (

                            <LoaderCircle size={17} className="animate-spin" />

                          ) : (

                            <Plus size={17} />

                          )}

                          Add Movie

                        </button>

                      )

                    ) : hidden ? (

                      <button

                        type="button"

                        onClick={() => restoreMovie(movie)}

                        disabled={Boolean(actionMovie)}

                        className="flex w-full items-center justify-center gap-2 rounded-lg bg-green-600/15 px-3 py-2.5 text-sm font-medium text-green-300 transition hover:bg-green-600/25 disabled:opacity-50"

                      >

                        {busy ? (

                          <LoaderCircle size={17} className="animate-spin" />

                        ) : (

                          <Eye size={17} />

                        )}

                        Restore Movie

                      </button>

                    ) : (

                      <button

                        type="button"

                        onClick={() => hideMovie(movie)}

                        disabled={Boolean(actionMovie)}

                        className="flex w-full items-center justify-center gap-2 rounded-lg bg-red-500/10 px-3 py-2.5 text-sm font-medium text-red-300 transition hover:bg-red-500/20 disabled:opacity-50"

                      >

                        {busy ? (

                          <LoaderCircle size={17} className="animate-spin" />

                        ) : (

                          <Trash2 size={16} />

                        )}

                        Hide Movie

                      </button>

                    )}

                  </div>

                </article>

              )

            })}

          </div>

        )}



        {deleteTarget && (

          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4" role="presentation">

            <div role="dialog" aria-modal="true" aria-labelledby="delete-movie-title"

              className="w-full max-w-md rounded-xl border border-red-500/30 bg-[#17171b] p-6 shadow-2xl">

              <h2 id="delete-movie-title" className="text-xl font-bold text-white">Permanently delete movie?</h2>

              <p className="mt-3 text-sm text-gray-300">

                Delete <strong>{deleteTarget.title}</strong> from the database? This cannot be undone.

                Movies with associated shows or bookings cannot be deleted. Use Hide Movie instead.

              </p>

              <label className="mt-4 block text-sm text-gray-300" htmlFor="confirm-movie-delete">

                Type <strong>DELETE</strong> to confirm

              </label>

              <input id="confirm-movie-delete" type="text" value={deleteConfirmation}

                onChange={(event) => setDeleteConfirmation(event.target.value)}

                className="mt-2 w-full rounded-lg border border-white/20 bg-black/30 p-3 text-white outline-none focus:border-red-400" />

              <div className="mt-5 flex justify-end gap-3">

                <button type="button" className="rounded-lg border border-white/20 px-4 py-2"

                  disabled={Boolean(actionMovie)} onClick={() => { setDeleteTarget(null); setDeleteConfirmation('') }}>Cancel</button>

                <button type="button" className="rounded-lg bg-red-700 px-4 py-2 font-medium disabled:opacity-50"

                  disabled={deleteConfirmation !== 'DELETE' || Boolean(actionMovie)} onClick={deleteMovie}>

                  {actionMovie ? 'Deleting...' : 'Delete permanently'}

                </button>

              </div>

            </div>

          </div>

        )}



        <p className="mt-6 text-xs text-gray-500">

          Hiding a movie is intended to preserve its database record. Make sure

          your backend's movie visibility logic is configured to exclude hidden

          movies from customer-facing listings.

        </p>

      </div>

    </div>

  )

}



export default ManageMovies
