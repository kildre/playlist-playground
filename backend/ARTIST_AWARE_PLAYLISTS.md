# Artist-Aware Playlist Creation

## Overview

The new **artist-aware playlist creation** functionality solves the problem of poor artist diversity in AI-generated playlists. It provides intelligent artist discovery and enforces track-per-artist limits to create well-balanced playlists.

## The Problem

The original implementation had several issues:

1. **Simple keyword search**: Converted detailed prompts into generic search queries, losing artist-specific requirements
2. **No artist diversity**: Could include many tracks from one artist and ignore others
3. **No similar artist discovery**: Didn't actually find artists similar to the specified ones
4. **Weak constraints**: AI curation didn't enforce hard limits on tracks per artist

### Example of Poor Results

**Prompt**: "using artists khruangbin, poolside, polo&pan, thievery corporation create an uptempo playlist with 2 songs from each artist"

**Old Result**: 30 tracks with:
- Khruangbin: 18 tracks ❌
- Thievery Corporation: 11 tracks ❌  
- Polo & Pan: 1 track ❌
- Poolside: 0 tracks ❌

## The Solution

The new system provides:

1. **Structured prompt parsing**: AI extracts artist names, track limits, tempo/mood requirements
2. **Similar artist discovery**: Uses Spotify's Related Artists API to find similar artists
3. **Artist-based track collection**: Gets top tracks from each artist individually
4. **Enforced diversity**: AI curation with hard limits + fallback enforcement
5. **Transparent results**: Returns artist distribution statistics

### Architecture

```
User Prompt
    ↓
parsePlaylistPrompt (AI)
    → Extract: seedArtists, tracksPerArtist, tempo, totalTracks
    ↓
For each seed artist:
    → searchArtist() - Find artist on Spotify
    → getSimilarArtists() - Get related artists
    ↓
For each artist (seed + similar):
    → getArtistTopTracks() - Collect tracks
    → Apply tempo/mood filters
    ↓
curateWithArtistLimits (AI)
    → Select best tracks
    → Enforce max tracks per artist
    ↓
enforceArtistDiversity (Fallback)
    → Hard enforcement if AI doesn't comply
    ↓
Create Playlist
```

## Usage

### REST API

```bash
# New artist-aware endpoint
curl -X POST http://localhost:3000/mcp/playlist/artist-aware \
  -H "Content-Type: application/json" \
  -d '{
    "prompt": "using artists khruangbin, poolside, polo&pan create an uptempo playlist with 2 songs from each artist",
    "playlistName": "Uptempo Mix"
  }'
```

### MCP Tool

```javascript
// Use the new create_artist_aware_playlist tool
{
  "tool": "create_artist_aware_playlist",
  "arguments": {
    "prompt": "using artists tame impala, mgmt create a psychedelic rock playlist with 3 tracks per artist",
    "playlistName": "Psychedelic Rock Mix"
  }
}
```

### Testing

```bash
# Run the test script
node test-artist-aware.js
```

## API Endpoints

### POST `/mcp/playlist/artist-aware`

Create a playlist with artist diversity enforcement.

**Request Body**:
```json
{
  "prompt": "string (required) - Natural language description with artist names",
  "playlistName": "string (required) - Name for the playlist",
  "description": "string (optional) - Playlist description",
  "searchOnly": "boolean (optional) - Preview without creating playlist"
}
```

**Response**:
```json
{
  "playlistId": "spotify_playlist_id",
  "playlistUrl": "https://open.spotify.com/playlist/...",
  "trackCount": 30,
  "requirements": {
    "seedArtists": ["Khruangbin", "Poolside", "Polo & Pan", "Thievery Corporation"],
    "tracksPerArtist": 2,
    "includeSimilarArtists": true,
    "tempo": "uptempo",
    "mood": [],
    "totalTracks": 30
  },
  "artistDistribution": {
    "Khruangbin": 2,
    "Poolside": 2,
    "Polo & Pan": 2,
    "Thievery Corporation": 2,
    "Bonobo": 2,
    "Maribou State": 2,
    // ... more artists
  },
  "tracks": [...]
}
```

## Prompt Format

The AI can understand various prompt formats:

```
"using artists [artist1], [artist2], [artist3] create a [tempo/mood] playlist with [N] songs from each artist"

"create an uptempo playlist from khruangbin, poolside and similar artists, 2 tracks each"

"make me a chill playlist featuring tame impala, mgmt, and related bands, max 3 per artist"
```

### Extracted Information

- **Seed Artists**: Artist names mentioned in the prompt
- **Tracks per Artist**: Number specified or default (2)
- **Include Similar Artists**: Default true unless "only these artists" is specified
- **Tempo/Energy**: Keywords like uptempo, chill, energetic, slow
- **Mood**: Additional mood descriptors
- **Total Tracks**: Target playlist size (default 30)

## Key Functions

### `parsePlaylistPrompt(userPrompt)`
Uses AI to extract structured requirements from natural language.

### `searchArtist(artistName)`
Finds an artist on Spotify by name.

### `getSimilarArtists(artistId, limit)`
Gets related/similar artists using Spotify's API.

### `getArtistTopTracks(artistId, limit)`
Retrieves an artist's most popular tracks.

### `curateWithArtistLimits(prompt, tracks, targetCount, maxPerArtist)`
AI-powered curation that enforces artist diversity.

### `enforceArtistDiversity(tracks, targetCount, maxPerArtist)`
Fallback function that hard-enforces track limits per artist.

### `createArtistAwarePlaylist(options)`
Main function that orchestrates the entire process.

## Benefits

✅ **Better Artist Diversity**: Ensures even distribution of tracks across artists

✅ **Similar Artist Discovery**: Automatically finds and includes related artists

✅ **Precise Requirements**: AI understands and enforces specific track limits

✅ **Transparent**: Returns detailed statistics about artist distribution

✅ **Flexible**: Works with various natural language formats

✅ **Reliable**: Has fallback enforcement if AI doesn't comply with limits

## Comparison: Old vs New

| Feature | Old Method | New Method |
|---------|-----------|------------|
| Artist parsing | Simple keyword search | AI-powered extraction |
| Similar artists | ❌ Not supported | ✅ Spotify Related Artists API |
| Track selection | Generic search results | Artist-specific top tracks |
| Diversity | Weak AI suggestion | Hard enforcement + AI |
| Track limits | Often ignored | Strictly enforced |
| Tempo filtering | Keyword search only | Direct filtering of tracks |
| Transparency | Basic track list | Detailed artist distribution |

## When to Use

### Use `create_artist_aware_playlist` when:
- User specifies artist names
- User wants balanced artist representation
- User mentions "similar artists" or "related artists"
- User specifies track limits per artist

### Use `create_spotify_playlist` (original) when:
- Generic mood/genre requests without specific artists
- User doesn't care about artist diversity
- Simple search queries work well

## Future Improvements

Potential enhancements:

1. **Audio Features Filtering**: Use Spotify's audio features API for precise tempo/energy filtering
2. **Genre Constraints**: Filter by specific genres
3. **Popularity Ranges**: Allow targeting mainstream vs underground artists
4. **Time Period**: Filter by release year/era
5. **Custom Artist Ratios**: Allow different track counts for different artists
6. **Exclude Artists**: Ability to exclude certain artists or tracks

## Examples

### Example 1: Balanced Mix
```
Prompt: "using artists khruangbin, poolside, polo&pan create an uptempo playlist with 2 songs each"

Result: 
- Khruangbin: 2 tracks ✓
- Poolside: 2 tracks ✓
- Polo & Pan: 2 tracks ✓
- Similar artists: 2 tracks each ✓
```

### Example 2: More Tracks Per Artist
```
Prompt: "create a psychedelic rock playlist from tame impala, mgmt, with 5 tracks from each and similar bands"

Result:
- Tame Impala: 5 tracks ✓
- MGMT: 5 tracks ✓
- Similar artists: 5 tracks each ✓
```

### Example 3: No Similar Artists
```
Prompt: "make a playlist with exactly these artists: radiohead, pink floyd, 3 tracks each, no other artists"

Result:
- Radiohead: 3 tracks ✓
- Pink Floyd: 3 tracks ✓
- No similar artists ✓
```
