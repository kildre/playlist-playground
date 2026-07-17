#!/usr/bin/env node
/**
 * Test script for artist-aware playlist creation
 * This demonstrates the new functionality that enforces artist diversity
 * 
 * Usage: node test-artist-aware.js
 */

import dotenv from "dotenv";
import { createArtistAwarePlaylist } from "./services/spotifyService.js";

dotenv.config();

async function testArtistAwarePlaylist() {
  console.log("🎵 Testing Artist-Aware Playlist Creation\n");
  console.log("=" .repeat(60));

  const testCases = [
    {
      name: "Test 1: Khruangbin and similar artists - Uptempo",
      prompt: "using artists khruangbin, poolside, polo&pan, thievery corporation create an uptempo playlist. the playlist should include 2 songs from each artist",
      playlistName: "Test: Artist-Aware Uptempo Mix",
    },
    {
      name: "Test 2: Search only mode (preview without creating)",
      prompt: "using artists tame impala, mgmt create a psychedelic rock playlist with 3 tracks per artist",
      playlistName: "Test: Psychedelic Preview",
      searchOnly: true,
    },
  ];

  for (const testCase of testCases) {
    try {
      console.log(`\n${testCase.name}`);
      console.log("-".repeat(60));
      console.log(`Prompt: "${testCase.prompt}"\n`);

      const result = await createArtistAwarePlaylist({
        prompt: testCase.prompt,
        playlistName: testCase.playlistName,
        searchOnly: testCase.searchOnly || false,
      });

      if (testCase.searchOnly) {
        console.log("\n✅ Search completed (no playlist created)");
      } else {
        console.log(`\n✅ Playlist created successfully!`);
        console.log(`Playlist ID: ${result.playlistId}`);
        console.log(`Playlist URL: ${result.playlistUrl}`);
      }
      
      console.log(`Total tracks: ${result.trackCount}`);
      console.log(`\nParsed Requirements:`);
      console.log(`- Seed Artists: ${result.requirements.seedArtists.join(", ")}`);
      console.log(`- Tracks per Artist: ${result.requirements.tracksPerArtist}`);
      console.log(`- Include Similar Artists: ${result.requirements.includeSimilarArtists}`);
      console.log(`- Tempo: ${result.requirements.tempo || "not specified"}`);
      console.log(`- Target Total: ${result.requirements.totalTracks}`);

      console.log(`\nArtist Distribution:`);
      for (const [artist, count] of Object.entries(result.artistDistribution)) {
        console.log(`- ${artist}: ${count} track${count > 1 ? 's' : ''}`);
      }

      console.log(`\nTracks:`);
      result.tracks.forEach((track, idx) => {
        console.log(`${idx + 1}. "${track.name}" by ${track.artist}`);
      });

    } catch (error) {
      console.error(`\n❌ Error: ${error.message}`);
      console.error(error.stack);
    }

    console.log("\n" + "=".repeat(60));
  }
}

// Run the tests
testArtistAwarePlaylist()
  .then(() => {
    console.log("\n✅ All tests completed");
    process.exit(0);
  })
  .catch((error) => {
    console.error("\n❌ Test failed:", error);
    process.exit(1);
  });
