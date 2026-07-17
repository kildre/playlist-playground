# Quick Start: Create Playlist with Exact Tracks

## The Problem You Had
When you created a playlist with specific track names, the system would find the artists but then add their *popular* tracks instead of the *exact* tracks you requested.

## The Solution
Use the new **exact tracks endpoint** that matches your specific track names!

## How to Use

### 1. Start the Backend Server (if not running)
```bash
cd backend
npm start
```

### 2. Create Your Track List
Format: `Track Name - Artist Name` (one per line)

Example:
```
La Ritournelle - Sébastien Tellier
Monte Carlo - Saint Privat
Breathe - Télépopmusik
Clair de Lune - Claude Debussy
Once Upon a Time in the West - Ennio Morricone
```

### 3. Make the API Request

#### Option A: Using curl
```bash
curl -X POST http://localhost:3000/mcp/playlist/exact-tracks \
  -H "Content-Type: application/json" \
  -d '{
    "trackList": "La Ritournelle - Sébastien Tellier\nMonte Carlo - Saint Privat\nBreathe - Télépopmusik",
    "playlistName": "My Exact Playlist"
  }'
```

#### Option B: Preview First (don't create yet)
```bash
curl -X POST http://localhost:3000/mcp/playlist/exact-tracks \
  -H "Content-Type: application/json" \
  -d '{
    "trackList": "La Ritournelle - Sébastien Tellier\nMonte Carlo - Saint Privat",
    "playlistName": "Test",
    "searchOnly": true
  }'
```

### 4. Check the Response
```json
{
  "playlistId": "3cEYpjA9oz9GiPac4AsH4n",
  "playlistUrl": "https://open.spotify.com/playlist/3cEYpjA9oz9GiPac4AsH4n",
  "tracksFound": 3,
  "tracksRequested": 3,
  "notFound": [],
  "tracks": [
    {
      "name": "La Ritournelle",
      "artist": "Sébastien Tellier",
      "album": "Politics",
      "requestedAs": "La Ritournelle - Sébastien Tellier"
    }
  ]
}
```

## Supported Formats

All of these work:
- `Track - Artist` ✓
- `Track – Artist` (en dash) ✓
- `Track by Artist` ✓

Separate tracks with:
- Newlines: `\n`
- Commas: `,`
- Semicolons: `;`

## Key Points

✅ **EXACT matching** - Finds the specific tracks you name
✅ **Fuzzy matching** - Handles slight variations in punctuation
✅ **Shows what's missing** - Returns list of tracks not found
✅ **Preview mode** - Use `searchOnly: true` to test first

## Differences from Other Endpoints

| What You Want | Use This Endpoint |
|---------------|-------------------|
| Exact tracks I specify | `/mcp/playlist/exact-tracks` ⭐ |
| AI picks tracks for me | `/mcp/playlist` |
| Artist discovery | `/mcp/playlist/artist-aware` |

## Examples

### Classical Music
```json
{
  "trackList": "Clair de Lune - Claude Debussy\nSpiegel im Spiegel - Arvo Pärt\nGnossienne No.1 - Erik Satie",
  "playlistName": "Classical Essentials"
}
```

### Film Scores
```json
{
  "trackList": "Once Upon a Time in the West - Ennio Morricone\nComptine d'un autre été - Yann Tiersen",
  "playlistName": "Film Music"
}
```

### French Electronic
```json
{
  "trackList": "La Ritournelle - Sébastien Tellier, Monte Carlo - Saint Privat, Breathe - Télépopmusik",
  "playlistName": "French Touch"
}
```

---

**That's it!** Your playlist will now contain exactly the tracks you specified. 🎵
