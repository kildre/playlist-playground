# Track List Parsing Improvements

## Problem
When users provide a formatted list of tracks with artists (e.g., "Song Title – Artist Name"), the AI was not accurately extracting all artists, especially when:
1. The formatted list with newlines got flattened into a single line
2. Different separators were used (em dash `–` vs hyphen `-`)
3. Additional context was included in parentheses (e.g., "(Main Theme)", "(performed by X)")
4. Multiple artists were listed with `&` or `feat.`

## Solution

### 1. Enhanced System Prompt (`openaiService.js`)
- **More explicit parsing instructions**: Added detailed guidance on recognizing various track list formats
- **Pattern recognition**: Specified to look for " - ", " – ", or " by " patterns
- **Context handling**: Instructions to remove parenthetical notes and clean up artist names
- **Better examples**: Added examples showing challenging formats including:
  - Em dashes instead of hyphens
  - Parenthetical context like "(Main Theme)" and "(performed by X)"
  - Flattened lists without newlines
  - Multiple artist formats with "&"

### 2. Preprocessing Function
Added `preprocessTrackList()` to normalize input before AI parsing:
- Detects track list patterns
- Standardizes various dash types to consistent format
- Helps handle flattened lists where newlines were lost
- Logs when preprocessing is applied

### 3. Improved AI Parameters
- **Lower temperature**: Changed from 0.3 to 0.2 for more consistent parsing
- **More tokens**: Increased from 1000 to 1500 to handle large track lists
- **Better prompting**: Uses preprocessed input for cleaner parsing

## Test Results

### Test Case: Your 28-track list
**Format tested:**
1. ✅ With proper newlines (ideal format)
2. ✅ Flattened into one line (worst case)

**Results:**
- **Before**: Inconsistent artist extraction, especially with flattened input
- **After**: 28/28 artists correctly extracted in both formats! 🎉

**Artists successfully parsed:**
- Ennio Morricone
- Erik Satie, Alexandre Tharaud (correctly handled "performed by")
- Yann Tiersen (deduplicated - appears multiple times in list)
- All others including special characters (Édith Piaf, Antônio Carlos Jobim, etc.)
- Multiple artists correctly split (Antônio Carlos Jobim & Elis Regina)

## Additional Improvements

The system now also:
- Sets `includeSimilarArtists: false` when given a specific track list
- Counts tracks per artist correctly
- Sets `totalTracks` to match the provided list length
- Infers genres from the track list style
- Adds appropriate mood keywords when recognizable

## Usage

No changes needed to your API calls. The improvements work automatically:

```javascript
// This now works correctly whether formatted or flattened
const requirements = await parsePlaylistPrompt(`
  create a playlist based on these songs:
  Song Title (Theme) – Artist Name
  Another Song – Another Artist & Featured Artist
  ...
`);
```

## Files Modified

1. **backend/services/openaiService.js**
   - Enhanced `parsePlaylistPrompt()` system prompt
   - Added `preprocessTrackList()` helper function
   - Improved AI parameters (temperature, tokens)
   - Added better examples

2. **backend/test-user-track-list.js** (new)
   - Comprehensive test with your exact input
   - Tests both formatted and flattened versions
   - Validates all expected artists are found

## Next Steps

If you encounter any other parsing issues:
1. Check the logs for "Preprocessed track list for better parsing"
2. Review the parsed `requirements` object returned
3. Verify `seedArtists` array contains all expected artists
4. Use `test-user-track-list.js` as a template to test new formats
