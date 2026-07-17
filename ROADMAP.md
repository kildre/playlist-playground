# Roadmap

## 1. Add More MCP Tools

Extend the MCP server with additional Spotify API integrations.

### Update Playlist
- Add `update_playlist` tool that accepts a playlist ID and fields to modify (name, description, public/private)
- Add `add_tracks_to_playlist` / `remove_tracks_from_playlist` tools
- Handle Spotify API write scopes (`playlist-modify-public`, `playlist-modify-private`)

### Get User's Playlists
- Add `get_user_playlists` tool that fetches all playlists for the authenticated user
- Support pagination for users with large libraries
- Return playlist metadata (id, name, track count, owner)

---

## 2. Playlist Recommendations Based on Listening History

Use Spotify's recently played and top tracks data to generate personalized recommendations.

- Fetch listening history via `get_recently_played` and `get_top_tracks` endpoints
- Extract seed tracks, artists, and genres from history
- Call Spotify's `/recommendations` endpoint with those seeds
- Surface recommendations as a new `get_recommendations` MCP tool
- Allow tuning via audio feature targets (energy, danceability, tempo, etc.)

---

## 3. Implement Collaborative Filtering

Build a recommendation layer that improves suggestions by finding users with similar taste.

- Collect and store user listening vectors (track play counts, liked songs)
- Compute user-user similarity (cosine similarity or Pearson correlation)
- Identify tracks highly rated by similar users but not yet heard by the current user
- Expose results via a `get_collaborative_recommendations` MCP tool
- Consider privacy: only use data from users who have opted in to sharing
