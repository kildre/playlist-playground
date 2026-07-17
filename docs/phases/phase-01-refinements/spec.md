# Phase 01 — Iterative Playlist Refinement

## Problem

The current playlist generator is one-shot. Once a playlist is generated, the only option is to reset and start over. Users have no way to say "make it more energetic" or "swap out the slow tracks" without losing their result.

## Solution

Add a refinement loop: after a successful generation, show a follow-up prompt input that sends the original prompt, current tracks, and the refinement instruction to GPT-4.1. The model returns an updated track selection which replaces the Spotify playlist in-place.

---

## Changes

### Backend

#### `openaiService.js` — new function `refinePlaylistTracks`
- Accepts: `originalPrompt`, `currentTracks[]`, `refinementPrompt`
- Sends GPT-4.1 the full context (original intent + what's currently in the playlist)
- Returns a list of track indices to keep + new search queries for replacements

#### `spotifyService.js` — new function `refinePlaylist`
- Accepts: `playlistId`, `refinementPrompt`, `originalPrompt`, `currentTracks[]`
- Calls `refinePlaylistTracks` from openaiService
- Searches Spotify for any new tracks needed
- Replaces playlist tracks via Spotify API (`PUT /playlists/{id}/tracks`)
- Returns updated `PlaylistResponse`

#### `routes/mcp.js` — new route `POST /mcp/playlist/refine`
- Body: `{ playlistId, playlistName, originalPrompt, currentTracks, refinementPrompt }`
- Delegates to `spotifyService.refinePlaylist`

### Frontend

#### `lib/api.ts` — new types + function
- `RefinePlaylistRequest` interface
- `RefinePlaylistResponse` (same shape as `PlaylistResponse`)
- `refinePlaylist()` fetch function → `POST /mcp/playlist/refine`

#### `App.tsx` — refinement UI after success
- `refinementPrompt` state field
- `refinementHistory` state — array of past refinement prompts shown as a chain
- After a result is shown: render a "Refine this playlist" textarea + submit button
- On refine submit: call `refinePlaylist()`, update `result` in place, append to history
- Separate loading state for refinement (`isRefining`) so the original result stays visible

---

## API Contract

### `POST /mcp/playlist/refine`

**Request:**
```json
{
  "playlistId": "37i9dQZF...",
  "playlistName": "Weekend Warmup",
  "originalPrompt": "house music 120-130 bpm",
  "currentTracks": [
    { "id": "...", "name": "Track", "artist": "Artist", "uri": "spotify:track:..." }
  ],
  "refinementPrompt": "make it more melodic and remove anything too hard"
}
```

**Response:** same shape as `PlaylistResponse`

---

## Acceptance Criteria

- [x] User can submit a follow-up prompt after a playlist is generated
- [x] The existing Spotify playlist is updated in-place (same URL)
- [x] Refinement history is shown as a chain of prompts under the result
- [x] The original generation form stays editable (user can still start fresh)
- [x] Refine button is disabled while a refinement is in-flight
