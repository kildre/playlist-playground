# Playlist Playground - AI & MCP Setup Guide

## 🎉 What's New

Your playlist generator now has three powerful AI features:

1. **Smart Query Generation** - GPT-4 transforms your natural language into optimized Spotify search queries
2. **Intelligent Track Curation** - AI analyzes and ranks tracks to pick the best matches for your prompt
3. **MCP Server** - AI assistants like Claude can now create playlists for you automatically

## 🚀 Getting Started

### Prerequisites

All API keys are now configured in `/backend/.env`:
- ✅ Spotify credentials (Client ID, Secret, Refresh Token)
- ✅ OpenAI API key

### Running the Backend

```bash
cd backend
npm run dev
```

The REST API runs on `http://localhost:3000`

### Using AI Features in the Web App

1. Start the frontend:
   ```bash
   cd frontend
   npm run dev
   ```

2. Open `http://localhost:5173`

3. Toggle **"Use AI for smart curation"** checkbox to enable:
   - GPT-4 will optimize your search query
   - AI will curate the best tracks from expanded results
   - More intelligent playlist generation

### Example Prompts

Try these with AI enabled vs disabled to see the difference:

- "lofi beats for late-night code sprints"
- "indie folk for a cabin weekend"  
- "90s hip hop with boom bap drums"
- "cinematic instrumentals inspired by sci-fi epics"

## 🤖 Using the MCP Server

The MCP server allows AI assistants (like Claude Desktop) to create playlists programmatically.

### Starting the MCP Server

```bash
cd backend
npm run mcp
```

The server uses stdio for communication with MCP clients.

### Configuring Claude Desktop

Add this to your Claude Desktop config (`~/Library/Application Support/Claude/claude_desktop_config.json` on macOS):

```json
{
  "mcpServers": {
    "spotify-playlist": {
      "command": "node",
      "args": ["/Users/kilian/dev/playlist-playground/backend/mcp-server.js"],
      "env": {
        "SPOTIFY_CLIENT_ID": "your-spotify-client-id",
        "SPOTIFY_CLIENT_SECRET": "your-spotify-client-secret",
        "SPOTIFY_REFRESH_TOKEN": "your-spotify-refresh-token",
        "OPENAI_API_KEY": "your-openai-api-key"
      }
    }
  }
}
```

Then restart Claude Desktop and you can ask:
> "Create a Spotify playlist called 'Morning Vibes' with upbeat indie rock for starting the day"

### Available MCP Tools

**create_spotify_playlist**
- Creates a playlist from a natural language prompt
- Parameters:
  - `prompt` (required): Description of desired music
  - `playlistName` (required): Name for the playlist
  - `description` (optional): Playlist description
  - `limit` (optional): Number of tracks (5-50, default 10)
  - `useAI` (optional): Enable AI features (default true)

**search_spotify_tracks**
- Search for tracks without creating a playlist
- Parameters:
  - `prompt` (required): Search description
  - `limit` (optional): Number of results (1-50, default 10)
  - `useAI` (optional): Enable AI query optimization (default true)

## 🧠 How the AI Works

### 1. Smart Query Generation
```
User: "lofi beats for late-night code sprints"
↓
GPT-4: "lofi chill beats instrumental"
↓
Spotify Search API
```

### 2. Intelligent Curation
```
Search returns 30 tracks
↓
GPT-4 analyzes:
- Relevance to original prompt
- Artist/track name alignment
- Variety (avoid same artist)
- Popularity as quality signal
↓
Returns best 10 tracks in optimal order
```

## 📁 New Files

- `/backend/services/openaiService.js` - AI query generation & curation
- `/backend/mcp-server.js` - MCP server implementation
- `/backend/get-refresh-token.js` - Helper to generate Spotify refresh token

## 🔒 Security Note

Never commit your `.env` file! It contains sensitive credentials:
- Spotify Client ID & Secret
- Spotify Refresh Token
- OpenAI API Key

The `.env` file is already in `.gitignore`.

## 🐛 Troubleshooting

**"Missing Spotify configuration values"**
- Check that all values in `.env` are filled in
- Restart the backend server after changing `.env`

**"OPENAI_API_KEY is not configured"**
- Verify the OpenAI key is in your `.env` file
- Check that it starts with `sk-proj-` or `sk-`

**AI features not working**
- Make sure you have the `useAI: true` flag enabled
- Check backend logs for OpenAI errors
- Verify your OpenAI API key has credits

**MCP server not connecting**
- Check the absolute path in Claude Desktop config
- Verify all environment variables are set
- Restart Claude Desktop after config changes

## 💡 Next Steps

- Add more MCP tools (update playlist, get user's playlists)
- Support other music services (Apple Music, YouTube Music)
- Add playlist recommendations based on listening history
- Implement collaborative filtering
