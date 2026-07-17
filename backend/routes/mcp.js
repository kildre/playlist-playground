import express from "express";
import {
  createPlaylistFromPrompt,
  createArtistAwarePlaylist,
  createPlaylistFromExactTracks,
  isLikelyExactTrackListPrompt,
  refinePlaylist,
} from "../services/spotifyService.js";
import { getMusicSites } from "../services/musicInfluencesService.js";

const router = express.Router();

router.post("/playlist", async (req, res) => {
  const { prompt, playlistName, limit, description, useAI = true, selectedSites } = req.body || {};

  if (!prompt || !playlistName) {
    return res.status(400).json({
      error: "Both 'prompt' and 'playlistName' are required.",
    });
  }

  try {
    const isExactTrackList = isLikelyExactTrackListPrompt(prompt);
    const result = isExactTrackList
      ? await createPlaylistFromExactTracks({
          trackList: prompt,
          playlistName,
          description,
        })
      : await createPlaylistFromPrompt({
          prompt,
          playlistName,
          limit,
          description,
          useAI,
          selectedSites,
        });
    return res.json(result);
  } catch (error) {
    console.error("Failed to create Spotify playlist from prompt:", error);
    return res.status(500).json({
      error: error.message || "Unable to create playlist at this time.",
    });
  }
});

router.post("/playlist/artist-aware", async (req, res) => {
  const { prompt, playlistName, description, searchOnly = false, limit, selectedSites } = req.body || {};

  if (!prompt) {
    return res.status(400).json({
      error: "'prompt' is required.",
    });
  }

  if (!searchOnly && !playlistName) {
    return res.status(400).json({
      error: "'playlistName' is required unless searchOnly is true.",
    });
  }

  try {
    const isExactTrackList = isLikelyExactTrackListPrompt(prompt);
    const result = isExactTrackList
      ? await createPlaylistFromExactTracks({
          trackList: prompt,
          playlistName,
          description,
          searchOnly,
        })
      : await createArtistAwarePlaylist({
          prompt,
          playlistName,
          description,
          searchOnly,
          limit: limit ? Number(limit) : undefined,
          selectedSites,
        });
    return res.json(result);
  } catch (error) {
    console.error("Failed to create artist-aware playlist:", error);
    return res.status(500).json({
      error: error.message || "Unable to create playlist at this time.",
    });
  }
});

router.post("/playlist/exact-tracks", async (req, res) => {
  const { trackList, playlistName, description, searchOnly = false } = req.body || {};

  if (!trackList) {
    return res.status(400).json({
      error: "'trackList' is required. Provide tracks in format: 'Track Name - Artist Name'",
    });
  }

  if (!searchOnly && !playlistName) {
    return res.status(400).json({
      error: "'playlistName' is required unless searchOnly is true.",
    });
  }

  try {
    const result = await createPlaylistFromExactTracks({
      trackList,
      playlistName,
      description,
      searchOnly,
    });
    return res.json(result);
  } catch (error) {
    console.error("Failed to create playlist from exact tracks:", error);
    return res.status(500).json({
      error: error.message || "Unable to create playlist at this time.",
    });
  }
});

router.post("/playlist/refine", async (req, res) => {
  const { playlistId, originalPrompt, currentTracks, refinementPrompt } = req.body || {};

  if (!playlistId || !refinementPrompt || !currentTracks?.length) {
    return res.status(400).json({
      error: "'playlistId', 'refinementPrompt', and 'currentTracks' are required.",
    });
  }

  try {
    const result = await refinePlaylist({ playlistId, originalPrompt, currentTracks, refinementPrompt });
    return res.json(result);
  } catch (error) {
    console.error("Failed to refine playlist:", error);
    return res.status(500).json({
      error: error.message || "Unable to refine playlist at this time.",
    });
  }
});

router.get("/influences/sites", (req, res) => {
  res.json({ sites: getMusicSites() });
});

export default router;
