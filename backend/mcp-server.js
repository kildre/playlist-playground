#!/usr/bin/env node
import { Server } from "@modelcontextprotocol/sdk/server/index.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import {
  CallToolRequestSchema,
  ListToolsRequestSchema,
} from "@modelcontextprotocol/sdk/types.js";
import dotenv from "dotenv";
import {
  createPlaylistFromPrompt,
  createArtistAwarePlaylist,
  createPlaylistFromExactTracks,
  isLikelyExactTrackListPrompt,
} from "./services/spotifyService.js";

dotenv.config();

const server = new Server(
  {
    name: "spotify-playlist-mcp",
    version: "1.0.0",
  },
  {
    capabilities: {
      tools: {},
    },
  }
);

// Define the create_playlist tool
server.setRequestHandler(ListToolsRequestSchema, async () => {
  return {
    tools: [
      {
        name: "create_spotify_playlist",
        description:
          "Create a Spotify playlist based on a natural language prompt. The AI will generate an optimized search query and curate tracks intelligently.",
        inputSchema: {
          type: "object",
          properties: {
            prompt: {
              type: "string",
              description:
                "Natural language description of the desired playlist (e.g., 'lofi beats for late-night coding', 'indie folk for a cabin weekend')",
            },
            playlistName: {
              type: "string",
              description: "Name for the new Spotify playlist",
            },
            description: {
              type: "string",
              description: "Optional description for the playlist",
            },
            limit: {
              type: "number",
              description: "Number of tracks to include (5-500, default: 10)",
              minimum: 5,
              maximum: 500,
            },
            useAI: {
              type: "boolean",
              description:
                "Whether to use AI for smart query generation and curation (default: true)",
            },
          },
          required: ["prompt", "playlistName"],
        },
      },
      {
        name: "create_artist_aware_playlist",
        description:
          "Create a Spotify playlist with intelligent artist discovery and diversity enforcement. Parses artist names from the prompt, finds similar artists, and enforces track-per-artist limits for better variety. Use this when the user mentions specific artists and wants a diverse playlist.",
        inputSchema: {
          type: "object",
          properties: {
            prompt: {
              type: "string",
              description:
                "Natural language description mentioning artist names and requirements (e.g., 'using artists khruangbin, poolside, polo&pan create an uptempo playlist with 2 songs from each artist')",
            },
            playlistName: {
              type: "string",
              description: "Name for the new Spotify playlist",
            },
            description: {
              type: "string",
              description: "Optional description for the playlist",
            },
          },
          required: ["prompt", "playlistName"],
        },
      },
      {
        name: "search_spotify_tracks",
        description:
          "Search for tracks on Spotify using a natural language prompt. Returns track details without creating a playlist.",
        inputSchema: {
          type: "object",
          properties: {
            prompt: {
              type: "string",
              description: "Natural language description of tracks to search for",
            },
            limit: {
              type: "number",
              description: "Number of tracks to return (1-500, default: 10)",
              minimum: 1,
              maximum: 500,
            },
            useAI: {
              type: "boolean",
              description:
                "Whether to use AI for smart query generation (default: true)",
            },
          },
          required: ["prompt"],
        },
      },
    ],
  };
});

// Handle tool execution
server.setRequestHandler(CallToolRequestSchema, async (request) => {
  const { name, arguments: args } = request.params;

  try {
    if (name === "create_spotify_playlist") {
      const { prompt, playlistName, description, limit = 10, useAI = true } = args;

      if (!prompt || typeof prompt !== "string") {
        throw new Error("prompt is required and must be a string");
      }
      if (!playlistName || typeof playlistName !== "string") {
        throw new Error("playlistName is required and must be a string");
      }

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
            description,
            limit,
            useAI,
          });

      return {
        content: [
          {
            type: "text",
            text: JSON.stringify(
              {
                success: true,
                playlistId: result.playlistId,
                playlistUrl: result.playlistUrl,
                trackCount: result.trackCount,
                message: `Created playlist "${playlistName}" with ${result.trackCount} tracks`,
                tracks: result.tracks,
              },
              null,
              2
            ),
          },
        ],
      };
    }

    if (name === "create_artist_aware_playlist") {
      const { prompt, playlistName, description } = args;

      if (!prompt || typeof prompt !== "string") {
        throw new Error("prompt is required and must be a string");
      }
      if (!playlistName || typeof playlistName !== "string") {
        throw new Error("playlistName is required and must be a string");
      }

      const isExactTrackList = isLikelyExactTrackListPrompt(prompt);
      const result = isExactTrackList
        ? await createPlaylistFromExactTracks({
            trackList: prompt,
            playlistName,
            description,
          })
        : await createArtistAwarePlaylist({
            prompt,
            playlistName,
            description,
          });

      return {
        content: [
          {
            type: "text",
            text: JSON.stringify(
              {
                success: true,
                playlistId: result.playlistId,
                playlistUrl: result.playlistUrl,
                trackCount: result.trackCount,
                requirements: result.requirements,
                artistDistribution: result.artistDistribution,
                message: `Created artist-aware playlist "${playlistName}" with ${result.trackCount} tracks from ${Object.keys(result.artistDistribution).length} artists`,
                tracks: result.tracks,
              },
              null,
              2
            ),
          },
        ],
      };
    }

    if (name === "search_spotify_tracks") {
      const { prompt, limit = 10, useAI = true } = args;

      if (!prompt || typeof prompt !== "string") {
        throw new Error("prompt is required and must be a string");
      }

      const isExactTrackList = isLikelyExactTrackListPrompt(prompt);
      const result = isExactTrackList
        ? await createPlaylistFromExactTracks({
            trackList: prompt,
            playlistName: "temp", // Won't be used
            searchOnly: true,
          })
        : await createPlaylistFromPrompt({
            prompt,
            playlistName: "temp", // Won't be used
            limit,
            useAI,
            searchOnly: true, // Add flag to only search, not create playlist
          });

      return {
        content: [
          {
            type: "text",
            text: JSON.stringify(
              {
                success: true,
                trackCount: result.tracks.length,
                tracks: result.tracks,
              },
              null,
              2
            ),
          },
        ],
      };
    }

    throw new Error(`Unknown tool: ${name}`);
  } catch (error) {
    return {
      content: [
        {
          type: "text",
          text: JSON.stringify(
            {
              success: false,
              error: error.message,
            },
            null,
            2
          ),
        },
      ],
      isError: true,
    };
  }
});

// Start the server
async function main() {
  const transport = new StdioServerTransport();
  await server.connect(transport);
  console.error("Spotify Playlist MCP server running on stdio");
}

main().catch((error) => {
  console.error("Server error:", error);
  process.exit(1);
});
