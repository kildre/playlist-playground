export interface MusicSite {
  name: string;
  rssUrl: string;
  enabled: boolean;
}

export interface CreatePlaylistRequest {
  prompt: string;
  playlistName: string;
  description?: string;
  limit?: number;
  useAI?: boolean;
  selectedSites?: string[];
}

export interface ArtistAwarePlaylistRequest {
  prompt: string;
  playlistName: string;
  description?: string;
  searchOnly?: boolean;
  limit?: number;
  selectedSites?: string[];
}

export interface ExactTracksPlaylistRequest {
  trackList: string;
  playlistName: string;
  description?: string;
  searchOnly?: boolean;
}

export interface PlaylistTrack {
  id: string;
  name: string;
  artist: string;
  album: string;
  uri: string;
  previewUrl?: string | null;
  popularity?: number;
  audioFeatures?: {
    tempo: number;
    energy: number;
    valence: number;
  } | null;
}

export interface PlaylistResponse {
  playlistId?: string;
  playlistUrl?: string;
  trackCount?: number;
  message?: string;
  tracks: PlaylistTrack[];
  requirements?: {
    seedArtists: string[];
    tracksPerArtist: number;
    includeSimilarArtists: boolean;
    tempo: string | null;
    mood: string[];
    totalTracks: number;
    additionalNotes: string;
  };
  artistDistribution?: Record<string, number>;
}

class ApiError extends Error {
  status?: number;

  constructor(message: string, status?: number) {
    super(message);
    this.name = "ApiError";
    this.status = status;
  }
}

const defaultApiBaseUrl = "http://localhost:3000";

const buildApiUrl = (path: string) => {
  const baseUrl =
    import.meta.env.VITE_API_BASE_URL?.replace(/\/+$/, "") ||
    defaultApiBaseUrl;

  const sanitizedPath = path.startsWith("/") ? path : `/${path}`;
  return `${baseUrl}${sanitizedPath}`;
};

export const fetchMusicSites = async (): Promise<MusicSite[]> => {
  const response = await fetch(buildApiUrl("/mcp/influences/sites"));
  if (!response.ok) return [];
  const data = await response.json().catch(() => ({ sites: [] }));
  return (data.sites ?? []) as MusicSite[];
};

export const createPlaylistFromPrompt = async (
  payload: CreatePlaylistRequest
): Promise<PlaylistResponse> => {
  const response = await fetch(buildApiUrl("/mcp/playlist"), {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
    },
    body: JSON.stringify(payload),
  });

  const data = await response.json().catch(() => null);

  if (!response.ok) {
    const message =
      (data && (data.error || data.message)) ||
      `Request failed with status ${response.status}`;
    throw new ApiError(message, response.status);
  }

  return data as PlaylistResponse;
};

export interface RefinePlaylistRequest {
  playlistId: string;
  originalPrompt: string;
  currentTracks: PlaylistTrack[];
  refinementPrompt: string;
}

export const refinePlaylist = async (
  payload: RefinePlaylistRequest
): Promise<PlaylistResponse> => {
  const response = await fetch(buildApiUrl("/mcp/playlist/refine"), {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });

  const data = await response.json().catch(() => null);

  if (!response.ok) {
    const message =
      (data && (data.error || data.message)) ||
      `Request failed with status ${response.status}`;
    throw new ApiError(message, response.status);
  }

  return data as PlaylistResponse;
};

export const createArtistAwarePlaylist = async (
  payload: ArtistAwarePlaylistRequest
): Promise<PlaylistResponse> => {
  const response = await fetch(buildApiUrl("/mcp/playlist/artist-aware"), {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
    },
    body: JSON.stringify(payload),
  });

  const data = await response.json().catch(() => null);

  if (!response.ok) {
    const message =
      (data && (data.error || data.message)) ||
      `Request failed with status ${response.status}`;
    throw new ApiError(message, response.status);
  }

  return data as PlaylistResponse;
};

export const createPlaylistFromExactTracks = async (
  payload: ExactTracksPlaylistRequest
): Promise<PlaylistResponse> => {
  const response = await fetch(buildApiUrl("/mcp/playlist/exact-tracks"), {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
    },
    body: JSON.stringify(payload),
  });

  const data = await response.json().catch(() => null);

  if (!response.ok) {
    const message =
      (data && (data.error || data.message)) ||
      `Request failed with status ${response.status}`;
    throw new ApiError(message, response.status);
  }

  return data as PlaylistResponse;
};
