import fetch from "node-fetch";
import {
  generateSpotifySearchQuery,
  curateTrackSelection,
  parsePlaylistPrompt,
  curateWithArtistLimits,
  refinePlaylistTracks,
  discoverSimilarArtists,
} from "./openaiService.js";
import { fetchMusicInfluences } from "./musicInfluencesService.js";

const tokenEndpoint = "https://accounts.spotify.com/api/token";
const spotifyApiBase = "https://api.spotify.com/v1";

let cachedAccessToken = null;
let tokenExpiry = 0;
let cachedUserProfile = null;

const requiredEnvVars = [
  "SPOTIFY_CLIENT_ID",
  "SPOTIFY_CLIENT_SECRET",
  "SPOTIFY_REFRESH_TOKEN",
];

const SPOTIFY_QUERY_SAFE_MAX = 240;

const validateEnv = () => {
  const missing = requiredEnvVars.filter((key) => !process.env[key]);

  if (missing.length) {
    throw new Error(
      `Missing Spotify configuration values: ${missing.join(", ")}`
    );
  }
};

const refreshAccessToken = async () => {
  validateEnv();
  const params = new URLSearchParams();
  params.append("grant_type", "refresh_token");
  params.append("refresh_token", process.env.SPOTIFY_REFRESH_TOKEN);

  const authorization = Buffer.from(
    `${process.env.SPOTIFY_CLIENT_ID}:${process.env.SPOTIFY_CLIENT_SECRET}`
  ).toString("base64");

  const response = await fetch(tokenEndpoint, {
    method: "POST",
    headers: {
      Authorization: `Basic ${authorization}`,
      "Content-Type": "application/x-www-form-urlencoded",
    },
    body: params.toString(),
  });

  if (!response.ok) {
    const errorBody = await response.text();
    throw new Error(
      `Failed to refresh Spotify access token: ${response.status} ${errorBody}`
    );
  }

  const payload = await response.json();
  cachedAccessToken = payload.access_token;
  tokenExpiry = Date.now() + payload.expires_in * 1000;
  return cachedAccessToken;
};

const getAccessToken = async (force = false) => {
  if (!force && cachedAccessToken && Date.now() < tokenExpiry - 1000) {
    return cachedAccessToken;
  }

  return refreshAccessToken();
};

const spotifyFetch = async (path, options = {}, retry = true) => {
  const token = await getAccessToken();
  const headers = {
    Authorization: `Bearer ${token}`,
    ...(options.headers || {}),
  };

  if (options.body && !headers["Content-Type"]) {
    headers["Content-Type"] = "application/json";
  }

  const response = await fetch(`${spotifyApiBase}${path}`, {
    ...options,
    headers,
  });

  if (response.status === 401 && retry) {
    cachedAccessToken = null;
    return spotifyFetch(path, options, false);
  }

  if (!response.ok) {
    const errorBody = await response.text();
    console.error(`Spotify API Error - Path: ${path}`);
    console.error(`Status: ${response.status}`);
    console.error(`Body sent:`, options.body);
    console.error(`Response:`, errorBody);
    throw new Error(
      `Spotify API request failed (${response.status}): ${errorBody}`
    );
  }

  if (response.status === 204) {
    return null;
  }

  return response.json();
};

const getCurrentUserProfile = async () => {
  if (cachedUserProfile) {
    return cachedUserProfile;
  }

  cachedUserProfile = await spotifyFetch("/me");
  console.log(`Spotify user profile fetched: ${cachedUserProfile.id} (${cachedUserProfile.display_name})`);
  return cachedUserProfile;
};

const toSpotifySafeQuery = (value) => {
  const compact = String(value ?? "").replace(/\s+/g, " ").trim();
  if (compact.length <= SPOTIFY_QUERY_SAFE_MAX) {
    return compact;
  }
  const clipped = compact.slice(0, SPOTIFY_QUERY_SAFE_MAX);
  const lastSpace = clipped.lastIndexOf(" ");
  return (lastSpace > 24 ? clipped.slice(0, lastSpace) : clipped).trim();
};

const sanitizeArtistCandidate = (value = "") => {
  if (!value) return "";

  let candidate = String(value).trim();
  candidate = candidate
    .replace(/^[\-•*\d.)\s]+/, "")
    .replace(/[,:;\s]+$/, "")
    .replace(/\s+[–—―-]\s+.*$/, "") // strip trailing descriptive clause
    .trim();

  const slashParts = candidate
    .split("/")
    .map((p) => p.trim())
    .filter(Boolean);
  if (slashParts.length > 0) {
    // Keep first listed primary name for searching.
    candidate = slashParts[0];
  }

  if (candidate.length > 80) {
    candidate = candidate.slice(0, 80).trim();
  }

  return candidate;
};

const extractArtistsFromDescriptiveList = (prompt = "") => {
  const normalized = String(prompt).replace(/[–—―]/g, "-");
  const lines = normalized
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);

  const artists = [];
  for (const line of lines) {
    const parts = line.split(/\s-\s/);
    if (parts.length < 2) continue;

    const left = sanitizeArtistCandidate(parts[0]);
    const right = parts.slice(1).join(" - ").trim();
    const firstRightChar = right.replace(/^['"(\[]+/, "").trim().charAt(0);
    const rightLooksDescriptive =
      /^[a-z]$/.test(firstRightChar) ||
      ((right.match(/,/g) || []).length >= 1 && right.split(/\s+/).filter(Boolean).length >= 5);

    if (left && rightLooksDescriptive) {
      artists.push(left);
    }
  }

  return artists;
};

const dedupeArtists = (artists = []) => {
  const seen = new Set();
  const output = [];
  for (const artist of artists) {
    const cleaned = sanitizeArtistCandidate(artist);
    if (!cleaned) continue;
    const key = cleaned.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    output.push(cleaned);
  }
  return output;
};

const searchTracksByPrompt = async (prompt, limit = 10, filters = {}) => {
  // Spotify's search limit is 50 per request
  // For larger limits, we'll make multiple requests with different offsets
  const maxPerRequest = 50;
  const allTracks = [];
  
  // Build the search query with filters
  let searchQuery = prompt;
  
  // Add year filter if provided
  if (filters.releaseYears && filters.releaseYears.length > 0) {
    // If multiple years, use range or multiple year: clauses
    if (filters.releaseYears.length === 1) {
      searchQuery += ` year:${filters.releaseYears[0]}`;
    } else {
      // Sort years and use range
      const sortedYears = [...filters.releaseYears].sort();
      searchQuery += ` year:${sortedYears[0]}-${sortedYears[sortedYears.length - 1]}`;
    }
  }
  
  // Add "new" tag if recency is specified
  if (filters.releaseRecency === "recent") {
    searchQuery += ` tag:new`;
  }
  
  searchQuery = toSpotifySafeQuery(searchQuery);
  console.log(`Searching Spotify with query: "${searchQuery}"`);
  
  // Calculate how many requests we need
  const requestsNeeded = Math.ceil(Math.min(limit, 500) / maxPerRequest);
  
  for (let i = 0; i < requestsNeeded; i++) {
    const offset = i * maxPerRequest;
    const currentLimit = Math.min(maxPerRequest, limit - offset);
    
    const query = new URLSearchParams({
      q: searchQuery,
      type: "track",
      limit: String(currentLimit),
      offset: String(offset),
    });

    const response = await spotifyFetch(`/search?${query.toString()}`);
    allTracks.push(...response.tracks.items);
    
    // If we got fewer results than requested, there are no more tracks
    if (response.tracks.items.length < currentLimit) {
      break;
    }
  }
  
  return allTracks;
};

/**
 * Filter tracks by release date and album type
 */
const filterTracksByRelease = (tracks, filters = {}) => {
  return tracks.filter(track => {
    // Filter by album type (single vs album)
    if (filters.albumType && filters.albumType !== "both") {
      const albumType = track.album?.album_type?.toLowerCase();
      if (filters.albumType === "single" && albumType !== "single") {
        return false;
      }
      if (filters.albumType === "album" && albumType !== "album") {
        return false;
      }
    }
    
    // Filter by release date
    const releaseDate = track.album?.release_date;
    if (!releaseDate) {
      return true; // Keep tracks without release date info
    }
    
    // Parse release date (can be YYYY, YYYY-MM, or YYYY-MM-DD)
    const dateParts = releaseDate.split('-');
    const releaseYear = parseInt(dateParts[0]);
    const releaseMonth = dateParts.length >= 2 ? parseInt(dateParts[1]) : null;
    
    // Filter by year
    if (filters.releaseYears && filters.releaseYears.length > 0) {
      if (!filters.releaseYears.includes(releaseYear)) {
        return false;
      }
    }
    
    // Filter by month (only if year matches or no year filter)
    if (filters.releaseMonths && filters.releaseMonths.length > 0) {
      if (!releaseMonth || !filters.releaseMonths.includes(releaseMonth)) {
        return false;
      }
    }
    
    return true;
  });
};

/**
 * Search for an artist by name and return the first match
 */
const searchArtist = async (artistName) => {
  const sanitizedArtist = sanitizeArtistCandidate(artistName);
  const safeArtistQuery = toSpotifySafeQuery(sanitizedArtist || artistName);

  if (!safeArtistQuery) {
    return null;
  }

  // For very short artist names, try without quotes first for better results
  const useQuotes = safeArtistQuery.length > 4;
  const query = new URLSearchParams({
    q: useQuotes ? `artist:"${safeArtistQuery}"` : safeArtistQuery,
    type: "artist",
    limit: "10", // Get more results to find better matches
  });

  const response = await spotifyFetch(`/search?${query.toString()}`);
  
  if (!response.artists?.items || response.artists.items.length === 0) {
    // Try again with different query format if first attempt failed
    if (useQuotes) {
      const retryQuery = new URLSearchParams({
        q: safeArtistQuery,
        type: "artist",
        limit: "10",
      });
      const retryResponse = await spotifyFetch(`/search?${retryQuery.toString()}`);
      if (!retryResponse.artists?.items || retryResponse.artists.items.length === 0) {
        return null;
      }
      return findBestArtistMatch(safeArtistQuery, retryResponse.artists.items);
    }
    return null;
  }
  
  return findBestArtistMatch(safeArtistQuery, response.artists.items);
};

/**
 * Find the best matching artist from search results
 */
const findBestArtistMatch = (searchName, artists) => {
  // Find the best match by comparing normalized names
  const normalizedSearch = searchName.toLowerCase().replace(/[^a-z0-9]/g, '');
  const originalLower = searchName.toLowerCase().trim();
  
  // First pass: exact match (case-insensitive)
  for (const artist of artists) {
    const artistLower = artist.name.toLowerCase().trim();
    if (artistLower === originalLower) {
      console.log(`Found exact match: "${artist.name}" for "${searchName}"`);
      return artist;
    }
  }
  
  // Second pass: exact match after normalization
  for (const artist of artists) {
    const normalizedArtist = artist.name.toLowerCase().replace(/[^a-z0-9]/g, '');
    if (normalizedArtist === normalizedSearch) {
      console.log(`Found normalized match: "${artist.name}" for "${searchName}"`);
      return artist;
    }
  }
  
  // Third pass: for short names, check if it's a word boundary match
  if (searchName.length <= 4) {
    for (const artist of artists) {
      const artistLower = artist.name.toLowerCase();
      // Match as standalone word or at word boundaries
      const wordPattern = new RegExp(`\\b${originalLower.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`, 'i');
      if (wordPattern.test(artistLower)) {
        console.log(`Found word-boundary match: "${artist.name}" for "${searchName}"`);
        return artist;
      }
    }
  }
  
  // Fourth pass: prefix matching (but only if similarity is good)
  for (const artist of artists) {
    const normalizedArtist = artist.name.toLowerCase().replace(/[^a-z0-9]/g, '');
    const minLength = Math.min(normalizedSearch.length, normalizedArtist.length);
    const maxLength = Math.max(normalizedSearch.length, normalizedArtist.length);
    
    if (normalizedArtist.startsWith(normalizedSearch) || normalizedSearch.startsWith(normalizedArtist)) {
      // Only accept if similarity is good (at least 70%)
      if (minLength / maxLength >= 0.7) {
        console.warn(`Using approximate match: "${artist.name}" for search "${searchName}"`);
        return artist;
      }
    }
  }
  
  // No good match found
  console.error(`No match found for "${searchName}" (searched returned: ${artists.map(a => a.name).join(', ')})`);
  return null;
};

/**
 * Get similar artists using Spotify's Related Artists endpoint
 */
const getSimilarArtists = async (artistId, limit = 10) => {
  const response = await spotifyFetch(`/artists/${artistId}/related-artists`);
  return response.artists.slice(0, limit);
};

/**
 * Get top tracks for a specific artist
 */
const getArtistTopTracks = async (artistId, limit = 10) => {
  // Spotify returns top tracks for a market, US is most comprehensive
  const response = await spotifyFetch(`/artists/${artistId}/top-tracks?market=US`);
  return response.tracks.slice(0, limit);
};

/**
 * Get audio features for multiple tracks (for tempo/energy filtering)
 */
const getAudioFeatures = async (trackIds) => {
  if (!trackIds || trackIds.length === 0) return [];
  
  // Spotify allows max 100 tracks per request
  const batchSize = 100;
  const allFeatures = [];
  
  for (let i = 0; i < trackIds.length; i += batchSize) {
    const batch = trackIds.slice(i, i + batchSize);
    const ids = batch.join(',');
    const response = await spotifyFetch(`/audio-features?ids=${ids}`);
    allFeatures.push(...response.audio_features.filter(f => f !== null));
  }
  
  return allFeatures;
};

/**
 * Get tracks from artist's playlists (e.g., "This Is [Artist]" playlists)
 * Returns tracks by the artist found in relevant playlists
 */
const getTracksFromArtistPlaylists = async (artistName, artistId, limit = 20) => {
  try {
    // Search for official artist playlists (like "This Is Artist" playlists)
    const playlistQuery = new URLSearchParams({
      q: toSpotifySafeQuery(`This Is ${artistName}`),
      type: "playlist",
      limit: "3",
    });
    
    const searchResponse = await spotifyFetch(`/search?${playlistQuery.toString()}`);
    
    if (!searchResponse.playlists?.items || searchResponse.playlists.items.length === 0) {
      return [];
    }
    
    const tracks = [];
    const trackIds = new Set();
    
    // Get tracks from the playlists
    for (const playlist of searchResponse.playlists.items) {
      try {
        // Get playlist tracks
        const playlistTracksResponse = await spotifyFetch(`/playlists/${playlist.id}/tracks?limit=50`);
        
        // Filter for tracks by the target artist
        for (const item of playlistTracksResponse.items) {
          if (!item.track || trackIds.has(item.track.id)) continue;
          
          // Check if any of the track's artists matches our target artist
          const hasMatchingArtist = item.track.artists?.some(artist => 
            artist.id === artistId || 
            artist.name.toLowerCase() === artistName.toLowerCase()
          );
          
          if (hasMatchingArtist) {
            tracks.push(item.track);
            trackIds.add(item.track.id);
            
            if (tracks.length >= limit) {
              return tracks;
            }
          }
        }
      } catch (playlistError) {
        console.warn(`Error fetching playlist ${playlist.id}:`, playlistError.message);
      }
    }
    
    return tracks;
  } catch (error) {
    console.warn(`Error searching playlists for ${artistName}:`, error.message);
    return [];
  }
};

/**
 * Search for tracks by a specific artist with optional filters
 */
const searchTracksByArtist = async (artistName, limit = 10, filters = {}) => {
  const safeArtist = toSpotifySafeQuery(sanitizeArtistCandidate(artistName) || artistName);
  let query = `artist:"${safeArtist}"`;
  
  // Add filters if provided
  if (filters.genre) {
    query += ` genre:"${filters.genre}"`;
  }

  query = toSpotifySafeQuery(query);
  
  const params = new URLSearchParams({
    q: query,
    type: "track",
    limit: String(Math.min(limit, 50)),
  });

  const response = await spotifyFetch(`/search?${params.toString()}`);
  return response.tracks.items;
};

const normalizeForMatch = (value = "") =>
  value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/\([^)]*\)/g, "")
    .replace(/[^a-z0-9\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim();

const isStrongTrackMatch = (spotifyTrackName, requestedTrackName) => {
  const spotifyNorm = normalizeForMatch(spotifyTrackName);
  const requestedNorm = normalizeForMatch(requestedTrackName);

  if (!spotifyNorm || !requestedNorm) return false;
  if (spotifyNorm === requestedNorm) return true;

  // Allow clean title vs remaster/live/version suffixes.
  return (
    spotifyNorm.startsWith(`${requestedNorm} `) ||
    requestedNorm.startsWith(`${spotifyNorm} `)
  );
};

const isStrongArtistMatch = (spotifyArtistName, requestedArtistName) => {
  const spotifyNorm = normalizeForMatch(spotifyArtistName);
  const requestedNorm = normalizeForMatch(requestedArtistName);

  if (!spotifyNorm || !requestedNorm) return false;
  if (spotifyNorm === requestedNorm) return true;

  // Allow common formatting differences only.
  return (
    spotifyNorm.startsWith(`${requestedNorm} `) ||
    requestedNorm.startsWith(`${spotifyNorm} `)
  );
};

export const isLikelyExactTrackListPrompt = (prompt = "") => {
  if (!prompt || typeof prompt !== "string") return false;

  const text = prompt.trim();
  if (!text) return false;

  const normalized = text.replace(/[–—―]/g, "-");
  const lines = normalized
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);

  const lower = normalized.toLowerCase();

  // Strongly signals an artist-centric request, not exact track matching.
  if (
    /based on these artists/.test(lower) ||
    /songs?\s+for\s+each/.test(lower) ||
    /tracks?\s+per\s+artist/.test(lower) ||
    /using artists?/.test(lower)
  ) {
    return false;
  }

  // Explicit exact-track cues should always win.
  if (
    /exact\s+artist\s+and\s+song/.test(lower) ||
    /exact\s+artist\s*[-/]?\s*song/.test(lower) ||
    /artist\s+and\s+song\s+combination/.test(lower) ||
    /exact\s+track\s+list/.test(lower)
  ) {
    return true;
  }

  const dashPairs = lines
    .map((line) => {
      const parts = line.split(/\s-\s/);
      if (parts.length < 2) return null;
      return {
        left: parts[0].trim(),
        right: parts.slice(1).join(" - ").trim(),
      };
    })
    .filter(Boolean);

  const pairLineCount = dashPairs.length;
  if (pairLineCount >= 3) {
    // If most right-hand sides read like descriptive prose, this is likely
    // an artist list with descriptions, not exact tracks.
    let descriptiveRightCount = 0;
    for (const pair of dashPairs) {
      const right = pair.right;
      const firstChar = right.replace(/^['"(\[]+/, "").trim().charAt(0);
      const startsLowercase = /^[a-z]$/.test(firstChar);
      const commaHeavy = (right.match(/,/g) || []).length >= 1;
      const wordCount = right.split(/\s+/).filter(Boolean).length;
      if (startsLowercase || (commaHeavy && wordCount >= 5)) {
        descriptiveRightCount += 1;
      }
    }

    if (descriptiveRightCount / pairLineCount >= 0.5) {
      return false;
    }

    return true;
  }

  const byPatternCount = lines.filter((line) => /.+\sby\s.+/i.test(line)).length;
  if (byPatternCount >= 3) return true;

  return false;
};

const splitTrackListLines = (trackList) => {
  const newlineLines = trackList
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);

  if (newlineLines.length > 1) {
    return newlineLines;
  }

  // Fallback for one-line lists: split by semicolons first, then commas.
  if (trackList.includes(";")) {
    return trackList
      .split(";")
      .map((line) => line.trim())
      .filter(Boolean);
  }

  return trackList
    .split(",")
    .map((line) => line.trim())
    .filter(Boolean);
};

/**
 * Search for a specific track by name and artist
 * Returns the best match or null if not found
 */
const searchSpecificTrack = async (trackName, artistName) => {
  // Clean up track name - remove parentheticals and extra info
  const cleanTrackName = trackName.replace(/\([^)]*\)/g, '').trim();
  
  const safeArtist = toSpotifySafeQuery(sanitizeArtistCandidate(artistName) || artistName);
  const safeTrack = toSpotifySafeQuery(cleanTrackName);
  const query = toSpotifySafeQuery(`track:"${safeTrack}" artist:"${safeArtist}"`);
  const params = new URLSearchParams({
    q: query,
    type: "track",
    limit: "10",
  });

  const response = await spotifyFetch(`/search?${params.toString()}`);
  
  if (!response.tracks?.items || response.tracks.items.length === 0) {
    return null;
  }
  
  // Strict match: only accept requested track + artist, never "closest" substitutes.
  for (const track of response.tracks.items) {
    const trackMatches = isStrongTrackMatch(track.name, cleanTrackName);
    const artistMatches = track.artists.some((artist) =>
      isStrongArtistMatch(artist.name, artistName)
    );

    if (trackMatches && artistMatches) {
      return track;
    }
  }

  return null;
};

const createPlaylist = async ({ name, description }) => {
  // Spotify has limits: name max 100 chars, description max 300 chars
  // Also remove newlines and extra whitespace
  const sanitizedName = name.trim().slice(0, 100);
  const sanitizedDescription = description 
    ? description.replace(/\n/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 300)
    : "";
  
  console.log(`Creating playlist: "${sanitizedName}"`);
  
  // Use the simpler endpoint that doesn't require user ID in path
  return spotifyFetch(`/me/playlists`, {
    method: "POST",
    body: JSON.stringify({
      name: sanitizedName,
      description: sanitizedDescription,
      public: false,
    }),
  });
};

const addTracksToPlaylist = async (playlistId, trackUris) => {
  if (!trackUris.length) {
    return null;
  }

  // Spotify allows max 100 tracks per request
  const batchSize = 100;
  const batches = [];
  
  for (let i = 0; i < trackUris.length; i += batchSize) {
    const batch = trackUris.slice(i, i + batchSize);
    batches.push(batch);
  }
  
  // Add tracks in batches
  for (const batch of batches) {
    await spotifyFetch(`/playlists/${playlistId}/tracks`, {
      method: "POST",
      body: JSON.stringify({ uris: batch }),
    });
  }
  
  console.log(`Added ${trackUris.length} tracks in ${batches.length} batch(es)`);
  return { addedCount: trackUris.length };
};

export const createPlaylistFromPrompt = async ({
  prompt,
  playlistName,
  description = "",
  limit = 10,
  useAI = false,
  searchOnly = false,
  useMusicInfluences = true,
  selectedSites,
}) => {
  if (!prompt) {
    throw new Error("A prompt is required to search for music.");
  }

  if (!searchOnly && !playlistName) {
    throw new Error("A playlist name is required.");
  }

  // Fetch music site influences in parallel with query generation when AI is enabled
  let searchQuery = prompt;
  if (useAI) {
    try {
      const influences = useMusicInfluences ? await fetchMusicInfluences(selectedSites) : "";
      if (influences) {
        console.log(`Fetched music influences from ${influences.match(/^\[/gm)?.length ?? 0} sites`);
      }
      searchQuery = await generateSpotifySearchQuery(prompt, influences);
      console.log(`AI-generated search query: "${searchQuery}" (from: "${prompt}")`);
    } catch (error) {
      console.warn("Failed to generate AI search query, using original prompt:", error.message);
    }
  }

  // Search for more tracks than needed if using AI curation
  // For AI: get 2x the requested amount (up to 100) for better curation
  // For non-AI: get exactly what was requested
  const searchLimit = useAI ? Math.min(limit * 3, 500) : limit;
  const tracks = await searchTracksByPrompt(searchQuery, searchLimit);

  if (!tracks?.length) {
    return {
      message: "No tracks found for the provided prompt.",
      tracks: [],
    };
  }

  // Use AI to curate the best tracks if enabled
  let selectedTracks = tracks;
  if (useAI && tracks.length > limit) {
    try {
      selectedTracks = await curateTrackSelection(prompt, tracks, limit);
      console.log(`AI curated ${selectedTracks.length} tracks from ${tracks.length} options`);
    } catch (error) {
      console.warn("Failed to curate tracks with AI, using top results:", error.message);
      selectedTracks = tracks.slice(0, limit);
    }
  } else {
    selectedTracks = tracks.slice(0, limit);
  }

  // If search only mode, return tracks without creating playlist
  if (searchOnly) {
    return {
      trackCount: selectedTracks.length,
      tracks: selectedTracks.map((track) => ({
        id: track.id,
        name: track.name,
        artist: track.artists.map((artist) => artist.name).join(", "),
        album: track.album.name,
        uri: track.uri,
        previewUrl: track.preview_url,
        popularity: track.popularity,
      })),
    };
  }

  const playlist = await createPlaylist({
    name: playlistName,
    description: description || `Playlist generated for: ${prompt}${useAI ? " (AI-curated)" : ""}`,
  });

  await addTracksToPlaylist(
    playlist.id,
    selectedTracks.map((track) => track.uri)
  );

  return {
    playlistId: playlist.id,
    playlistUrl: playlist.external_urls?.spotify,
    trackCount: selectedTracks.length,
    tracks: selectedTracks.map((track) => ({
      id: track.id,
      name: track.name,
      artist: track.artists.map((artist) => artist.name).join(", "),
      album: track.album.name,
      uri: track.uri,
      previewUrl: track.preview_url,
    })),
  };
};

/**
 * Create a playlist with artist-aware curation
 * This method discovers similar artists and enforces track-per-artist limits
 */
export const createArtistAwarePlaylist = async ({
  prompt,
  playlistName,
  description = "",
  searchOnly = false,
  limit,
  useMusicInfluences = true,
  selectedSites,
}) => {
  if (!prompt) {
    throw new Error("A prompt is required to search for music.");
  }

  if (!searchOnly && !playlistName) {
    throw new Error("A playlist name is required.");
  }

  // Fetch music site influences and parse the prompt in parallel
  console.log("Parsing prompt requirements...");
  const [requirements, influences] = await Promise.all([
    parsePlaylistPrompt(prompt),
    useMusicInfluences ? fetchMusicInfluences(selectedSites) : Promise.resolve(""),
  ]);

  // Re-parse with influences if sites returned content and no explicit seed artists yet
  if (influences && requirements.seedArtists.length === 0 && requirements.referenceArtists.length === 0) {
    console.log("Re-parsing with music influences...");
    const refined = await parsePlaylistPrompt(prompt, influences);
    Object.assign(requirements, refined);
  }

  // Discovery mode: user gave reference bands to avoid — find the actual target artists
  if (requirements.seedArtists.length === 0 && requirements.referenceArtists.length > 0) {
    console.log(`Discovery mode: finding artists similar to [${requirements.referenceArtists.join(", ")}]...`);
    const discovered = await discoverSimilarArtists(prompt, requirements.referenceArtists, influences);
    console.log(`Discovered ${discovered.length} target artists:`, discovered.join(", "));
    requirements.seedArtists = discovered;

    // "Recent" in this context means the AI should select recently-active artists,
    // not that every individual track must have a 2025/2026 release date.
    // Clear date constraints so we get the discovered artists' full catalog.
    requirements.releaseYears = null;
    requirements.releaseMonths = null;
    requirements.releaseRecency = null;
  }

  if (limit) {
    requirements.totalTracks = limit;
    if (requirements.seedArtists.length > 0) {
      const minPerArtist = Math.ceil(limit / requirements.seedArtists.length);
      if (minPerArtist > requirements.tracksPerArtist) {
        requirements.tracksPerArtist = minPerArtist;
      }
    }
  }

  // Deterministic cleanup for artist-description prompts so we only search artist names.
  const extractedFromPrompt = extractArtistsFromDescriptiveList(prompt);
  if (extractedFromPrompt.length > 0) {
    requirements.seedArtists = dedupeArtists([
      ...(requirements.seedArtists || []),
      ...extractedFromPrompt,
    ]);
  } else {
    requirements.seedArtists = dedupeArtists(requirements.seedArtists || []);
  }

  // Convert "recent" recency to actual years if not already set (applies to both branches)
  if (requirements.releaseRecency === "recent" && !requirements.releaseYears) {
    const now = new Date();
    const years = new Set([now.getFullYear()]);
    if (now.getMonth() < 6) years.add(now.getFullYear() - 1);
    requirements.releaseYears = [...years];
    console.log(`Converted releaseRecency "recent" to years: ${requirements.releaseYears}`);
  }

  console.log("Parsed requirements:", JSON.stringify(requirements, null, 2));

  // Check if this is a genre-based request (no artists specified)
  if ((!requirements.seedArtists || requirements.seedArtists.length === 0) &&
      requirements.genres && requirements.genres.length > 0) {
    console.log("Genre-based playlist request detected, using multi-query search approach...");

    let searchFilters = {
      releaseYears: requirements.releaseYears,
      releaseRecency: requirements.releaseRecency,
    };

    // Build one optimized search query per genre for better coverage
    const perQueryLimit = Math.ceil(Math.min(requirements.totalTracks * 3, 500) / requirements.genres.length);
    const seenIds = new Set();
    const rawTracks = [];

    for (const genre of requirements.genres) {
      let searchQuery = genre;
      if (requirements.tempo) searchQuery += ` ${requirements.tempo}`;
      try {
        searchQuery = await generateSpotifySearchQuery(searchQuery);
        console.log(`Genre query for "${genre}": "${searchQuery}"`);
      } catch {
        // keep the raw genre string
      }
      const results = await searchTracksByPrompt(searchQuery, perQueryLimit, searchFilters);
      for (const track of results) {
        if (!seenIds.has(track.id)) {
          seenIds.add(track.id);
          rawTracks.push(track);
        }
      }
    }

    console.log(`Fetched ${rawTracks.length} unique tracks across ${requirements.genres.length} genre queries`);
    
    if (!rawTracks || rawTracks.length === 0) {
      return {
        message: "No tracks found matching the genre criteria.",
        tracks: [],
      };
    }
    
    console.log(`Found ${rawTracks.length} tracks before filtering`);
    
    // Apply post-search filtering for release dates and album type
    const filterOptions = {
      releaseYears: searchFilters.releaseYears,
      releaseMonths: requirements.releaseMonths,
      albumType: requirements.albumType,
    };
    
    let tracks = filterTracksByRelease(rawTracks, filterOptions);
    console.log(`${tracks.length} tracks after date/type filtering (removed ${rawTracks.length - tracks.length})`);
    
    if (tracks.length === 0) {
      return {
        message: `No tracks found matching the release date criteria (${requirements.releaseMonths ? `months: ${requirements.releaseMonths.join(', ')}` : ''} ${requirements.releaseYears ? `years: ${requirements.releaseYears.join(', ')}` : ''} ${requirements.albumType !== 'both' ? `type: ${requirements.albumType}` : ''})`,
        tracks: [],
        requirements,
      };
    }
    
    console.log(`Found ${tracks.length} tracks after filtering for genre search`);

    // Remove any tracks from explicitly excluded artists
    if (requirements.excludeArtists?.length > 0) {
      const excludeSet = new Set(requirements.excludeArtists.map((a) => a.toLowerCase()));
      const before = tracks.length;
      tracks = tracks.filter((t) => !excludeSet.has(t.artists?.[0]?.name?.toLowerCase() ?? ""));
      console.log(`Removed ${before - tracks.length} tracks from excluded artists`);
    }

    // Use AI to curate with artist diversity
    let curatedTracks;
    try {
      curatedTracks = await curateWithArtistLimits(
        prompt, 
        tracks, 
        requirements.totalTracks,
        requirements.tracksPerArtist
      );
      console.log(`AI curated ${curatedTracks.length} tracks from ${tracks.length} options`);
    } catch (error) {
      console.warn("Failed to curate with AI, using manual diversity enforcement:", error.message);
      // Fallback: manually enforce artist diversity
      const artistCounts = new Map();
      curatedTracks = [];
      
      for (const track of tracks) {
        if (curatedTracks.length >= requirements.totalTracks) break;
        
        const artistName = track.artists?.[0]?.name;
        const currentCount = artistCounts.get(artistName) || 0;
        
        if (currentCount < requirements.tracksPerArtist) {
          curatedTracks.push(track);
          artistCounts.set(artistName, currentCount + 1);
        }
      }
    }
    
    // If search only mode, return tracks without creating playlist
    if (searchOnly) {
      const artistCounts = new Map();
      curatedTracks.forEach(track => {
        const artistName = track.artists?.[0]?.name;
        artistCounts.set(artistName, (artistCounts.get(artistName) || 0) + 1);
      });
      
      return {
        trackCount: curatedTracks.length,
        requirements,
        artistDistribution: Object.fromEntries(artistCounts),
        tracks: curatedTracks.map((track) => ({
          id: track.id,
          name: track.name,
          artist: track.artists.map((artist) => artist.name).join(", "),
          album: track.album.name,
          albumType: track.album.album_type,
          releaseDate: track.album.release_date,
          uri: track.uri,
          previewUrl: track.preview_url,
          popularity: track.popularity,
        })),
      };
    }
    
    // Create the playlist
    const playlist = await createPlaylist({
      name: playlistName,
      description: description || `${requirements.genres.join(', ')} playlist ${requirements.tempo ? `(${requirements.tempo})` : ''}`,
    });

    await addTracksToPlaylist(
      playlist.id,
      curatedTracks.map((track) => track.uri)
    );

    const finalArtistCounts = new Map();
    curatedTracks.forEach(track => {
      const artistName = track.artists?.[0]?.name;
      finalArtistCounts.set(artistName, (finalArtistCounts.get(artistName) || 0) + 1);
    });

    return {
      playlistId: playlist.id,
      playlistUrl: playlist.external_urls?.spotify,
      trackCount: curatedTracks.length,
      requirements,
      artistDistribution: Object.fromEntries(finalArtistCounts),
      tracks: curatedTracks.map((track) => ({
        id: track.id,
        name: track.name,
        artist: track.artists.map((artist) => artist.name).join(", "),
        album: track.album.name,
        albumType: track.album.album_type,
        releaseDate: track.album.release_date,
        uri: track.uri,
        previewUrl: track.preview_url,
      })),
    };
  }

  if (!requirements.seedArtists || requirements.seedArtists.length === 0) {
    throw new Error("No artists or genres could be identified in the prompt. Please specify artist names or music genres.");
  }

  // Discover all artists to include (seed + similar)
  const allArtists = new Map(); // artistId -> artistInfo
  const notFoundArtists = []; // Track which artists couldn't be found
  
  console.log(`Finding artist IDs for ${requirements.seedArtists.length} seed artists...`);
  for (const artistName of requirements.seedArtists) {
    try {
      const artist = await searchArtist(artistName);
      if (artist) {
        allArtists.set(artist.id, { name: artist.name, id: artist.id, isSeed: true });
        console.log(`Found seed artist: ${artist.name} (${artist.id})`);
      } else {
        console.warn(`Could not find artist: ${artistName}`);
        notFoundArtists.push(artistName);
      }
    } catch (error) {
      console.error(`Error searching for artist ${artistName}:`, error.message);
      notFoundArtists.push(artistName);
    }
  }

  if (allArtists.size === 0) {
    throw new Error(`None of the specified artists could be found on Spotify: ${notFoundArtists.join(', ')}`);
  }
  
  // Warn if some artists weren't found
  if (notFoundArtists.length > 0) {
    console.warn(`Warning: Could not find ${notFoundArtists.length} artist(s): ${notFoundArtists.join(', ')}`);
  }

  // Get similar artists if requested
  if (requirements.includeSimilarArtists) {
    console.log("Finding similar artists...");
    const seedArtistIds = Array.from(allArtists.keys());
    
    for (const seedId of seedArtistIds) {
      try {
        const similarArtists = await getSimilarArtists(seedId, 5);
        for (const similar of similarArtists) {
          if (!allArtists.has(similar.id)) {
            allArtists.set(similar.id, { name: similar.name, id: similar.id, isSeed: false });
            console.log(`Added similar artist: ${similar.name}`);
          }
        }
      } catch (error) {
        // 404 can happen if the artist has no related artists data
        if (error.message.includes('404')) {
          console.warn(`No related artists data available for artist ID ${seedId}`);
        } else {
          console.error(`Error getting similar artists for ${seedId}:`, error.message);
        }
      }
    }
  }

  console.log(`Total artists to search: ${allArtists.size}`);

  // Collect tracks from all artists with audio features
  const allTracks = [];
  const artistTrackCounts = new Map();

  for (const [artistId, artistInfo] of allArtists) {
    try {
      // Get top tracks for each artist (Spotify API returns max 10)
      let rawTracks = await getArtistTopTracks(artistId, 10);
      
      // If we need more tracks per artist, search for additional tracks
      if (requirements.tracksPerArtist > 10 || requirements.totalTracks / allArtists.size > 10) {
        console.log(`Need more tracks from ${artistInfo.name}, searching playlists and additional sources...`);
        
        // First, try to get tracks from artist playlists (e.g., "This Is [Artist]")
        const playlistTracks = await getTracksFromArtistPlaylists(artistInfo.name, artistId, 50);
        
        // Then search for additional tracks
        const searchTracks = await searchTracksByArtist(artistInfo.name, 50);
        
        // Combine all sources and deduplicate by track ID
        const trackIds = new Set(rawTracks.map(t => t.id));
        
        // Add playlist tracks first (usually better quality/more popular)
        for (const track of playlistTracks) {
          if (!trackIds.has(track.id)) {
            rawTracks.push(track);
            trackIds.add(track.id);
          }
        }
        
        // Then add search results
        for (const track of searchTracks) {
          if (!trackIds.has(track.id)) {
            rawTracks.push(track);
            trackIds.add(track.id);
          }
        }
        
        console.log(`Total tracks for ${artistInfo.name}: ${rawTracks.length} (${playlistTracks.length} from playlists, ${searchTracks.length} from search)`);
      }
      
      // Filter tracks by release date and album type
      const filterOptions = {
        releaseYears: requirements.releaseYears,
        releaseMonths: requirements.releaseMonths,
        albumType: requirements.albumType,
      };
      
      const tracks = filterTracksByRelease(rawTracks, filterOptions);
      
      if (tracks.length < rawTracks.length) {
        console.log(`${artistInfo.name}: ${tracks.length}/${rawTracks.length} tracks after date/type filtering`);
      }
      
      // Try to get audio features for tempo filtering (optional)
      let featuresMap = new Map();
      try {
        const trackIds = tracks.map(t => t.id);
        const audioFeatures = await getAudioFeatures(trackIds);
        featuresMap = new Map(audioFeatures.map(f => [f.id, f]));
      } catch (audioError) {
        console.warn(`Could not fetch audio features for ${artistInfo.name}, skipping tempo filtering:`, audioError.message);
      }
      
      for (const track of tracks) {
        const features = featuresMap.get(track.id);
        
        // Filter by tempo/energy if specified AND we have audio features
        if (requirements.tempo && features) {
          const tempoKeywords = requirements.tempo.toLowerCase();
          const energy = features.energy; // 0.0 to 1.0
          const tempo = features.tempo; // BPM
          const valence = features.valence; // positivity 0.0 to 1.0
          
          // Skip tracks that don't match tempo requirements
          if (tempoKeywords.includes('uptempo') || tempoKeywords.includes('energetic') || tempoKeywords.includes('upbeat')) {
            // Want high energy (>0.6) or fast tempo (>120 BPM)
            if (energy < 0.5 && tempo < 110) {
              console.log(`Skipping "${track.name}" - too slow (energy: ${energy.toFixed(2)}, tempo: ${tempo.toFixed(0)} BPM)`);
              continue;
            }
          } else if (tempoKeywords.includes('chill') || tempoKeywords.includes('slow') || tempoKeywords.includes('mellow')) {
            // Want low energy (<0.6) or slow tempo (<120 BPM)
            if (energy > 0.7 || tempo > 130) {
              console.log(`Skipping "${track.name}" - too energetic (energy: ${energy.toFixed(2)}, tempo: ${tempo.toFixed(0)} BPM)`);
              continue;
            }
          }
        }
        
        allTracks.push({
          ...track,
          artistInfo,
          audioFeatures: features,
        });
      }
      
      const filteredCount = allTracks.filter(t => t.artistInfo.id === artistId).length;
      artistTrackCounts.set(artistInfo.name, filteredCount);
      console.log(`Collected ${filteredCount} tracks from ${artistInfo.name}`);
    } catch (error) {
      console.error(`Error getting tracks for ${artistInfo.name}:`, error.message);
    }
  }

  if (allTracks.length === 0) {
    return {
      message: "No tracks found matching the criteria.",
      tracks: [],
    };
  }

  console.log(`Total tracks collected: ${allTracks.length}`);

  // Remove any tracks from explicitly excluded artists
  if (requirements.excludeArtists?.length > 0) {
    const excludeSet = new Set(requirements.excludeArtists.map((a) => a.toLowerCase()));
    const before = allTracks.length;
    for (let i = allTracks.length - 1; i >= 0; i--) {
      const name = allTracks[i].artists?.[0]?.name?.toLowerCase() ?? "";
      if (excludeSet.has(name)) allTracks.splice(i, 1);
    }
    console.log(`Removed ${before - allTracks.length} tracks from excluded artists`);
  }

  // DETERMINISTIC SELECTION: Round-robin with popularity sorting
  const targetCount = requirements.totalTracks;
  const maxPerArtist = requirements.tracksPerArtist;
  
  console.log(`Selecting ${targetCount} tracks with max ${maxPerArtist} per artist using deterministic algorithm...`);
  
  // Group tracks by artist
  const tracksByArtist = new Map();
  for (const track of allTracks) {
    const artistName = track.artists?.[0]?.name;
    if (!tracksByArtist.has(artistName)) {
      tracksByArtist.set(artistName, []);
    }
    tracksByArtist.get(artistName).push(track);
  }
  
  // Sort tracks within each artist by popularity (descending)
  for (const [artist, tracks] of tracksByArtist) {
    tracks.sort((a, b) => (b.popularity || 0) - (a.popularity || 0));
  }
  
  // Prioritize seed artists
  const seedArtistNames = Array.from(allArtists.values())
    .filter(a => a.isSeed)
    .map(a => a.name);
  const similarArtistNames = Array.from(allArtists.values())
    .filter(a => !a.isSeed)
    .map(a => a.name);
  
  // Round-robin selection: prioritize seed artists first
  const selectedTracks = [];
  const artistSelectionCount = new Map();
  
  // First pass: ensure all seed artists get their tracks
  for (const artistName of seedArtistNames) {
    const tracks = tracksByArtist.get(artistName) || [];
    const toTake = Math.min(maxPerArtist, tracks.length);
    selectedTracks.push(...tracks.slice(0, toTake));
    artistSelectionCount.set(artistName, toTake);
    console.log(`Seed artist ${artistName}: selected ${toTake} tracks`);
  }
  
  // Second pass: round-robin through similar artists
  let round = 0;
  while (selectedTracks.length < targetCount && round < maxPerArtist) {
    for (const artistName of similarArtistNames) {
      if (selectedTracks.length >= targetCount) break;
      
      const tracks = tracksByArtist.get(artistName) || [];
      const currentCount = artistSelectionCount.get(artistName) || 0;
      
      if (currentCount < maxPerArtist && currentCount < tracks.length) {
        selectedTracks.push(tracks[currentCount]);
        artistSelectionCount.set(artistName, currentCount + 1);
      }
    }
    round++;
  }
  
  const curatedTracks = selectedTracks.slice(0, targetCount);

  console.log(`Final selection: ${curatedTracks.length} tracks`);

  // Log artist distribution
  const finalArtistCounts = new Map();
  for (const track of curatedTracks) {
    const artistName = track.artists?.[0]?.name;
    finalArtistCounts.set(artistName, (finalArtistCounts.get(artistName) || 0) + 1);
  }
  console.log("Final artist distribution:", Object.fromEntries(finalArtistCounts));

  // If search only mode, return tracks without creating playlist
  if (searchOnly) {
    return {
      trackCount: curatedTracks.length,
      requirements,
      artistDistribution: Object.fromEntries(finalArtistCounts),
      tracks: curatedTracks.map((track) => ({
        id: track.id,
        name: track.name,
        artist: track.artists.map((artist) => artist.name).join(", "),
        album: track.album.name,
        albumType: track.album.album_type,
        releaseDate: track.album.release_date,
        uri: track.uri,
        previewUrl: track.preview_url,
        popularity: track.popularity,
        audioFeatures: track.audioFeatures ? {
          tempo: track.audioFeatures.tempo,
          energy: track.audioFeatures.energy,
          valence: track.audioFeatures.valence,
        } : null,
      })),
    };
  }

  // Create the playlist
  const playlist = await createPlaylist({
    name: playlistName,
    description: description || `${requirements.tempo || ''} playlist featuring ${requirements.seedArtists.join(', ')} and similar artists`,
  });

  await addTracksToPlaylist(
    playlist.id,
    curatedTracks.map((track) => track.uri)
  );

  return {
    playlistId: playlist.id,
    playlistUrl: playlist.external_urls?.spotify,
    trackCount: curatedTracks.length,
    requirements,
    artistDistribution: Object.fromEntries(finalArtistCounts),
    tracks: curatedTracks.map((track) => ({
      id: track.id,
      name: track.name,
      artist: track.artists.map((artist) => artist.name).join(", "),
      album: track.album.name,
      albumType: track.album.album_type,
      releaseDate: track.album.release_date,
      uri: track.uri,
      previewUrl: track.preview_url,
    })),
  };
};

/**
 * Create a playlist from an exact list of tracks specified by the user
 * Parses track list in format: "Track Name - Artist Name" or "Track Name by Artist Name"
 */
export const createPlaylistFromExactTracks = async ({
  trackList,
  playlistName,
  description = "",
  searchOnly = false,
}) => {
  if (!trackList || trackList.trim().length === 0) {
    throw new Error("A track list is required.");
  }

  if (!searchOnly && !playlistName) {
    throw new Error("A playlist name is required.");
  }

  console.log("Parsing exact track list...");

  const lines = splitTrackListLines(trackList)
    .map((line) => line.replace(/^[-*\d.)\s]+/, "").trim())
    .map((line) => line.replace(/,+\s*$/, "").trim())
    .filter((line) => line.length > 0);

  const artistFirstHint = /artist\s+and\s+song|artist\s*[-/]?\s*song|artist\s+track/i.test(
    trackList
  );

  const trackRequests = [];

  for (const line of lines) {
    // Try different separators: " - ", " – " (en dash), and " by ".
    let left;
    let right;
    let separatorType;

    if (line.includes(" - ")) {
      [left, right] = line.split(" - ").map((s) => s.trim());
      separatorType = "dash";
    } else if (line.includes(" – ")) {
      [left, right] = line.split(" – ").map((s) => s.trim());
      separatorType = "dash";
    } else if (line.toLowerCase().includes(" by ")) {
      [left, right] = line.split(/\s+by\s+/i).map((s) => s.trim());
      separatorType = "by";
    } else {
      console.warn(`Could not parse line: "${line}" - expected format "Track - Artist"`);
      continue;
    }

    if (!left || !right) {
      continue;
    }

    if (separatorType === "by") {
      trackRequests.push({
        trackName: left,
        artistName: right,
        alternateTrackName: null,
        alternateArtistName: null,
        originalLine: line,
      });
    } else if (artistFirstHint) {
      trackRequests.push({
        trackName: right,
        artistName: left,
        alternateTrackName: left,
        alternateArtistName: right,
        originalLine: line,
      });
    } else {
      trackRequests.push({
        trackName: left,
        artistName: right,
        alternateTrackName: right,
        alternateArtistName: left,
        originalLine: line,
      });
    }
  }

  if (trackRequests.length === 0) {
    throw new Error("Could not parse any tracks from the list. Expected format: 'Track Name - Artist Name'");
  }

  console.log(`Parsed ${trackRequests.length} track requests`);

  // Search for each track on Spotify
  const foundTracks = [];
  const notFoundTracks = [];

  for (const request of trackRequests) {
    console.log(`Searching for: "${request.trackName}" by "${request.artistName}"`);
    try {
      let track = await searchSpecificTrack(request.trackName, request.artistName);

      if (!track && request.alternateTrackName && request.alternateArtistName) {
        track = await searchSpecificTrack(request.alternateTrackName, request.alternateArtistName);
      }
      
      if (track) {
        foundTracks.push({
          ...track,
          requestedAs: request.originalLine,
        });
        console.log(`✓ Found: "${track.name}" by ${track.artists[0].name}`);
      } else {
        notFoundTracks.push(request.originalLine);
        console.log(`✗ Not found: "${request.trackName}" by "${request.artistName}"`);
      }
    } catch (error) {
      console.error(`Error searching for "${request.trackName}":`, error.message);
      notFoundTracks.push(request.originalLine);
    }
  }

  if (foundTracks.length === 0) {
    return {
      message: "None of the requested tracks could be found on Spotify.",
      tracksFound: 0,
      tracksRequested: trackRequests.length,
      notFound: notFoundTracks,
      tracks: [],
    };
  }

  console.log(`Successfully found ${foundTracks.length}/${trackRequests.length} tracks`);

  // If search only mode, return tracks without creating playlist
  if (searchOnly) {
    return {
      tracksFound: foundTracks.length,
      tracksRequested: trackRequests.length,
      notFound: notFoundTracks,
      tracks: foundTracks.map((track) => ({
        id: track.id,
        name: track.name,
        artist: track.artists.map((artist) => artist.name).join(", "),
        album: track.album.name,
        releaseDate: track.album.release_date,
        uri: track.uri,
        previewUrl: track.preview_url,
        popularity: track.popularity,
        requestedAs: track.requestedAs,
      })),
    };
  }

  // Create the playlist
  const playlist = await createPlaylist({
    name: playlistName,
    description: description || `Playlist with ${foundTracks.length} requested tracks`,
  });

  await addTracksToPlaylist(
    playlist.id,
    foundTracks.map((track) => track.uri)
  );

  // Build a user-friendly message
  let message = `Successfully created playlist with ${foundTracks.length} tracks`;
  if (notFoundTracks.length > 0) {
    message += `. Warning: ${notFoundTracks.length} track${notFoundTracks.length === 1 ? '' : 's'} could not be found and ${notFoundTracks.length === 1 ? 'was' : 'were'} not added to the playlist.`;
  }

  return {
    playlistId: playlist.id,
    playlistUrl: playlist.external_urls?.spotify,
    message,
    tracksFound: foundTracks.length,
    tracksRequested: trackRequests.length,
    notFound: notFoundTracks,
    tracks: foundTracks.map((track) => ({
      id: track.id,
      name: track.name,
      artist: track.artists.map((artist) => artist.name).join(", "),
      album: track.album.name,
      releaseDate: track.album.release_date,
      uri: track.uri,
      previewUrl: track.preview_url,
      requestedAs: track.requestedAs,
    })),
  };
};

export const refinePlaylist = async ({ playlistId, originalPrompt, currentTracks, refinementPrompt }) => {
  if (!playlistId) throw new Error("'playlistId' is required.");
  if (!refinementPrompt) throw new Error("'refinementPrompt' is required.");
  if (!currentTracks?.length) throw new Error("'currentTracks' must be a non-empty array.");

  const { keepIndices, replacements } = await refinePlaylistTracks(
    originalPrompt,
    currentTracks,
    refinementPrompt
  );

  // Build the kept tracks
  const keptTracks = keepIndices
    .filter((i) => i >= 0 && i < currentTracks.length)
    .map((i) => currentTracks[i]);

  // Search for replacement tracks
  const replacementTracks = [];
  for (const { searchQuery } of replacements) {
    const results = await searchTracksByPrompt(searchQuery, 3);
    const pick = results.find(
      (r) => !keptTracks.some((k) => k.uri === r.uri) &&
             !replacementTracks.some((rt) => rt.uri === r.uri)
    );
    if (pick) {
      replacementTracks.push({
        id: pick.id,
        name: pick.name,
        artist: pick.artists.map((a) => a.name).join(", "),
        album: pick.album.name,
        uri: pick.uri,
        previewUrl: pick.preview_url,
        popularity: pick.popularity,
      });
    }
  }

  const allTracks = [...keptTracks, ...replacementTracks];
  const uris = allTracks.map((t) => t.uri);

  // PUT replaces the entire playlist; follow with POST for overflow batches
  for (let i = 0; i < uris.length; i += 100) {
    const method = i === 0 ? "PUT" : "POST";
    await spotifyFetch(`/playlists/${playlistId}/tracks`, {
      method,
      body: JSON.stringify({ uris: uris.slice(i, i + 100) }),
    });
  }

  return {
    playlistId,
    tracks: allTracks,
    trackCount: allTracks.length,
    message: `Refined: kept ${keptTracks.length} track${keptTracks.length === 1 ? "" : "s"}, replaced ${replacementTracks.length}.`,
  };
};
