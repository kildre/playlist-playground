#!/usr/bin/env node
import dotenv from "dotenv";
import { createPlaylistFromPrompt } from "./services/spotifyService.js";

dotenv.config();

console.log("🧪 Testing Playlist Generator with AI Features\n");

const testCases = [
  {
    name: "Without AI",
    config: {
      prompt: "chill electronic music",
      playlistName: "Test Playlist (No AI)",
      limit: 5,
      useAI: false,
    },
  },
  {
    name: "With AI",
    config: {
      prompt: "chill electronic music",
      playlistName: "Test Playlist (With AI)",
      limit: 5,
      useAI: true,
    },
  },
];

async function runTest(testCase) {
  console.log(`\n📝 Running: ${testCase.name}`);
  console.log(`   Prompt: "${testCase.config.prompt}"`);
  console.log(`   AI Enabled: ${testCase.config.useAI}`);
  
  try {
    const result = await createPlaylistFromPrompt(testCase.config);
    
    console.log(`✅ Success!`);
    console.log(`   Playlist: ${result.playlistUrl}`);
    console.log(`   Tracks: ${result.trackCount}`);
    console.log(`   Top 3 tracks:`);
    result.tracks.slice(0, 3).forEach((track, i) => {
      console.log(`     ${i + 1}. ${track.name} - ${track.artist}`);
    });
  } catch (error) {
    console.error(`❌ Failed: ${error.message}`);
  }
}

async function main() {
  // Check environment variables
  const required = ["SPOTIFY_CLIENT_ID", "SPOTIFY_CLIENT_SECRET", "SPOTIFY_REFRESH_TOKEN"];
  const missing = required.filter((key) => !process.env[key]);
  
  if (missing.length) {
    console.error(`❌ Missing required environment variables: ${missing.join(", ")}`);
    process.exit(1);
  }
  
  if (!process.env.OPENAI_API_KEY) {
    console.warn("⚠️  OPENAI_API_KEY not set - AI features will fail");
  } else {
    console.log("✅ All environment variables configured");
  }
  
  // Run tests
  for (const testCase of testCases) {
    await runTest(testCase);
  }
  
  console.log("\n🎉 Tests complete!");
  console.log("\nNote: Check your Spotify account to see the created playlists.");
}

main().catch(console.error);
