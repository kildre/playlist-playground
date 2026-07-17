# Quick Start: Testing the Improved Playlist Generation

## The Problem You Had

Your prompt asked for 2 songs from each of 4 artists, but got:
- Khruangbin: 18 songs ❌
- Thievery Corporation: 11 songs ❌
- Polo & Pan: 1 song ❌
- Poolside: 0 songs ❌

## The Fix

I've implemented a new **artist-aware** playlist generator that:
1. Properly parses artist names from your prompt
2. Finds similar artists using Spotify's API
3. **Enforces** the track-per-artist limit you specify
4. Provides balanced, diverse playlists

## Quick Test (Right Now!)

### Option 1: Run the Test Script

```bash
cd backend
npm run test:artist-aware
```

This will test your exact prompt and show you the improved results.

### Option 2: Use the API Directly

1. Start your backend server (if not running):
```bash
cd backend
npm run dev
```

2. In another terminal, make a request:
```bash
curl -X POST http://localhost:3000/mcp/playlist/artist-aware \
  -H "Content-Type: application/json" \
  -d '{
    "prompt": "using artists khruangbin, poolside, polo&pan, thievery corporation create an uptempo playlist. the playlist should include 2 songs from each artist",
    "playlistName": "Test: Uptempo Mix",
    "searchOnly": true
  }'
```

Note: `searchOnly: true` means it won't create the playlist, just shows you what it would create.

### Option 3: Create a Real Playlist

Remove `searchOnly` or set it to `false` to actually create the playlist in your Spotify account:

```bash
curl -X POST http://localhost:3000/mcp/playlist/artist-aware \
  -H "Content-Type: application/json" \
  -d '{
    "prompt": "using artists khruangbin, poolside, polo&pan, thievery corporation create an uptempo playlist. the playlist should include 2 songs from each artist",
    "playlistName": "Uptempo Mix - Fixed!"
  }'
```

## What You'll See

The response will include:

```json
{
  "playlistId": "...",
  "playlistUrl": "https://open.spotify.com/playlist/...",
  "trackCount": 30,
  "requirements": {
    "seedArtists": ["Khruangbin", "Poolside", "Polo & Pan", "Thievery Corporation"],
    "tracksPerArtist": 2,
    "includeSimilarArtists": true,
    "tempo": "uptempo",
    "totalTracks": 30
  },
  "artistDistribution": {
    "Khruangbin": 2,
    "Poolside": 2,
    "Polo & Pan": 2,
    "Thievery Corporation": 2,
    "Bonobo": 2,
    "Thievery Corporation": 2,
    // ... more similar artists with 2 tracks each
  },
  "tracks": [
    // Full track list
  ]
}
```

## Key Improvements

✅ **Correct artist parsing** - AI extracts exact artist names from your prompt

✅ **Similar artist discovery** - Uses Spotify's Related Artists API

✅ **Enforced limits** - Guarantees exactly 2 tracks per artist (or whatever you specify)

✅ **Better variety** - More artists, less repetition

✅ **Transparent results** - Shows you exactly how many tracks per artist

## Try Different Prompts

The system is flexible:

```
"using artists khruangbin, poolside create a chill playlist with 3 songs each"

"make me an energetic playlist from tame impala, mgmt, 5 tracks per artist"

"create uptempo playlist with only these artists: polo&pan, poolside, 2 each, no others"
```

## Need Help?

See the full documentation in:
- `IMPROVEMENTS_SUMMARY.md` - Overview of changes
- `ARTIST_AWARE_PLAYLISTS.md` - Complete documentation

## Troubleshooting

**Error: Missing Spotify configuration**
- Make sure your `.env` file has `SPOTIFY_CLIENT_ID`, `SPOTIFY_CLIENT_SECRET`, and `SPOTIFY_REFRESH_TOKEN`

**Error: Missing OpenAI configuration**
- Make sure your `.env` file has `OPENAI_API_KEY`

**Playlist doesn't match prompt**
- Check the `requirements` object in the response to see what the AI understood
- Try rephrasing your prompt to be more explicit
- Look at the `artistDistribution` to verify track counts

**Still getting unbalanced results**
- The fallback enforcement should prevent this, but if it happens, please share the prompt and I can investigate
