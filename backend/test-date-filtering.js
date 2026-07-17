import dotenv from "dotenv";
import { createArtistAwarePlaylist } from "./services/spotifyService.js";

dotenv.config();

async function testDateFiltering() {
  console.log("=" .repeat(80));
  console.log("Testing Date Filtering for Recent Indie Singles");
  console.log("=".repeat(80));

  const testPrompt = "create a list of songs based on indie artists who had a release in October or November of 2025, no albums just singles";

  try {
    console.log(`\nPrompt: "${testPrompt}"\n`);

    const result = await createArtistAwarePlaylist({
      prompt: testPrompt,
      playlistName: "Test: Recent Indie Singles (Oct-Nov 2025)",
      description: "Testing date filtering for indie singles released in Oct/Nov 2025",
      searchOnly: true, // Don't create actual playlist
    });

    console.log("\n" + "=".repeat(80));
    console.log("RESULTS");
    console.log("=".repeat(80));

    console.log("\nParsed Requirements:");
    console.log(JSON.stringify(result.requirements, null, 2));

    console.log(`\nTotal Tracks Found: ${result.trackCount}`);

    if (result.tracks && result.tracks.length > 0) {
      console.log("\nSample Tracks (showing all):");
      console.log("-".repeat(80));

      result.tracks.forEach((track, idx) => {
        console.log(
          `${idx + 1}. "${track.name}" by ${track.artist}`
        );
        console.log(`   Album: ${track.album} (${track.albumType})`);
        console.log(`   Release: ${track.releaseDate}`);
        console.log(`   Popularity: ${track.popularity}`);
        console.log();
      });

      // Analyze release dates
      const releaseMonths = new Map();
      const albumTypes = new Map();

      result.tracks.forEach(track => {
        // Count by month
        if (track.releaseDate) {
          const month = track.releaseDate.substring(0, 7); // YYYY-MM
          releaseMonths.set(month, (releaseMonths.get(month) || 0) + 1);
        }

        // Count by album type
        albumTypes.set(track.albumType, (albumTypes.get(track.albumType) || 0) + 1);
      });

      console.log("\n" + "=".repeat(80));
      console.log("ANALYSIS");
      console.log("=".repeat(80));

      console.log("\nRelease Date Distribution:");
      const sortedMonths = [...releaseMonths.entries()].sort();
      sortedMonths.forEach(([month, count]) => {
        console.log(`  ${month}: ${count} tracks`);
      });

      console.log("\nAlbum Type Distribution:");
      albumTypes.forEach((count, type) => {
        console.log(`  ${type}: ${count} tracks`);
      });

      console.log("\nArtist Distribution:");
      Object.entries(result.artistDistribution || {}).forEach(([artist, count]) => {
        console.log(`  ${artist}: ${count} tracks`);
      });

      // Validation
      console.log("\n" + "=".repeat(80));
      console.log("VALIDATION");
      console.log("=".repeat(80));

      const hasNonSingles = result.tracks.some(t => t.albumType !== 'single');
      const hasWrongMonth = result.tracks.some(t => {
        if (!t.releaseDate) return false;
        const month = parseInt(t.releaseDate.split('-')[1]);
        const year = parseInt(t.releaseDate.split('-')[0]);
        return year !== 2025 || (month !== 10 && month !== 11);
      });

      if (hasNonSingles) {
        console.log("❌ FAIL: Found non-single tracks!");
      } else {
        console.log("✅ PASS: All tracks are singles");
      }

      if (hasWrongMonth) {
        console.log("❌ FAIL: Found tracks outside Oct/Nov 2025!");
      } else {
        console.log("✅ PASS: All tracks are from Oct/Nov 2025");
      }
    } else {
      console.log("\n⚠️  No tracks found - this might indicate:");
      console.log("1. The filters are working but no matching tracks exist");
      console.log("2. There's an issue with the search or filtering logic");
      console.log("3. The AI didn't parse the requirements correctly");
    }
  } catch (error) {
    console.error("\n❌ ERROR:", error.message);
    console.error(error.stack);
    process.exit(1);
  }

  console.log("\n" + "=".repeat(80));
  console.log("Test Complete");
  console.log("=".repeat(80));
}

testDateFiltering();
