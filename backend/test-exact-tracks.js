import { createPlaylistFromExactTracks } from "./services/spotifyService.js";

/**
 * Test script to create a playlist from an exact track list
 */
async function testExactTracks() {
  const trackList = `
    La Ritournelle - Sébastien Tellier
    Monte Carlo - Saint Privat
    Breathe - Télépopmusik
    Clair de Lune - Claude Debussy
    Once Upon a Time in the West - Ennio Morricone
  `;

  try {
    console.log("Testing exact track search (search only mode)...\n");
    
    const result = await createPlaylistFromExactTracks({
      trackList,
      playlistName: "Test Exact Tracks",
      searchOnly: true, // Don't actually create the playlist, just search
    });

    console.log("\n=== RESULTS ===");
    console.log(`Tracks requested: ${result.tracksRequested}`);
    console.log(`Tracks found: ${result.tracksFound}`);
    
    if (result.notFound && result.notFound.length > 0) {
      console.log(`\nNot found (${result.notFound.length}):`);
      result.notFound.forEach(track => console.log(`  ✗ ${track}`));
    }

    console.log(`\nFound tracks (${result.tracks.length}):`);
    result.tracks.forEach((track, i) => {
      console.log(`  ${i + 1}. "${track.name}" by ${track.artist}`);
      console.log(`     Requested as: ${track.requestedAs}`);
      console.log(`     Album: ${track.album} (${track.releaseDate})`);
      console.log(`     Spotify URI: ${track.uri}\n`);
    });

  } catch (error) {
    console.error("Error:", error.message);
  }
}

testExactTracks();
