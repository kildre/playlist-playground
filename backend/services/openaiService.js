import OpenAI from "openai";

let openaiClient = null;

const getOpenAIClient = () => {
  if (!openaiClient) {
    if (!process.env.OPENAI_API_KEY) {
      throw new Error("OPENAI_API_KEY is not configured");
    }
    openaiClient = new OpenAI({
      apiKey: process.env.OPENAI_API_KEY,
    });
  }
  return openaiClient;
};

/**
 * Transform a natural language prompt into an optimized Spotify search query.
 * @param {string} userPrompt
 * @param {string} [musicInfluences] - Optional recent music news summary from fetchMusicInfluences()
 */
export const generateSpotifySearchQuery = async (userPrompt, musicInfluences = "") => {
  const client = getOpenAIClient();

  const influencesSection = musicInfluences
    ? `\n\nRecent music news from trusted sources (use as inspiration for trending artists/genres):\n${musicInfluences}`
    : "";

  const systemPrompt = `You are a music search expert. Convert user descriptions into effective Spotify search queries.

Guidelines:
- Extract key genres, moods, artists, instruments, or eras
- Use Spotify's search syntax when helpful (genre:, artist:, year:)
- Keep queries concise (2-6 words typically work best)
- Focus on searchable terms that will match track metadata
- If recent music news is provided, you may reference trending artists or genres that fit the user's request
- Return ONLY the search query, nothing else

Examples:
User: "lofi beats for late-night code sprints"
Response: lofi chill beats instrumental

User: "indie folk for a cabin weekend"
Response: indie folk acoustic warm

User: "high-energy pop punk for a road trip"
Response: pop punk energetic upbeat

User: "jazzy coffee shop background vibes"
Response: jazz cafe background instrumental

User: "90s hip hop with boom bap drums"
Response: 90s hip hop boom bap${influencesSection}`;

  const response = await client.chat.completions.create({
    model: "gpt-5.5",
    messages: [
      { role: "system", content: systemPrompt },
      { role: "user", content: userPrompt },
    ],
    max_completion_tokens: 50,
  });

  const searchQuery = response.choices[0]?.message?.content?.trim();
  if (!searchQuery) {
    throw new Error("Failed to generate search query");
  }

  return searchQuery;
};

/**
 * Intelligently curate and rank tracks based on the original prompt
 */
export const curateTrackSelection = async (userPrompt, tracks, targetCount) => {
  if (tracks.length <= targetCount) {
    return tracks;
  }

  const client = getOpenAIClient();

  // Create a simplified track list for the LLM
  const trackSummaries = tracks.map((track, idx) => ({
    index: idx,
    name: track.name,
    artist: track.artists?.[0]?.name || "Unknown",
    popularity: track.popularity || 0,
  }));

  const systemPrompt = `You are a music curator. Given a user's original request and a list of tracks, select the ${targetCount} best tracks that match their intent.

Consider:
- Relevance to the user's mood, genre, and context
- Artist and track name alignment with the prompt
- Variety and flow (avoid too many tracks from the same artist)
- Track popularity as a quality signal

Respond with ONLY a JSON array of the selected track indices in your preferred order.
Example: [2, 5, 0, 8, 1, 9, 3, 7, 4, 6]`;

  const userMessage = `User request: "${userPrompt}"

Available tracks:
${trackSummaries.map((t) => `${t.index}. "${t.name}" by ${t.artist} (popularity: ${t.popularity})`).join("\n")}

Select the best ${targetCount} tracks.`;

  const response = await client.chat.completions.create({
    model: "gpt-5.5",
    messages: [
      { role: "system", content: systemPrompt },
      { role: "user", content: userMessage },
    ],
    max_completion_tokens: 1000,
    response_format: { type: "json_object" },
  });

  let selectedIndices;
  try {
    const content = response.choices[0]?.message?.content;
    const parsed = JSON.parse(content);

    // Handle different possible response formats
    selectedIndices = Array.isArray(parsed) ? parsed : parsed.indices || parsed.tracks || [];
    
    // Validate indices
    selectedIndices = selectedIndices
      .filter((idx) => typeof idx === "number" && idx >= 0 && idx < tracks.length)
      .slice(0, targetCount);
  } catch (error) {
    console.error("Failed to parse curation response:", error);
    // Fallback: return first N tracks
    return tracks.slice(0, targetCount);
  }

  // If we didn't get enough indices, fill with remaining tracks
  if (selectedIndices.length < targetCount) {
    const usedIndices = new Set(selectedIndices);
    for (let i = 0; i < tracks.length && selectedIndices.length < targetCount; i++) {
      if (!usedIndices.has(i)) {
        selectedIndices.push(i);
      }
    }
  }

  return selectedIndices.map((idx) => tracks[idx]);
};

/**
 * Preprocess user prompt to normalize track list formatting
 */
const preprocessTrackList = (prompt) => {
  // Check if this looks like a track list (contains " - " or " – " patterns)
  const hasTrackListPattern = /[^-]+ [-–] [^-]+/.test(prompt);
  
  if (!hasTrackListPattern) {
    return prompt; // Not a track list, return as-is
  }
  
  // If the text is one long line, try to add structure by separating tracks
  // Look for patterns where artist names are followed by track names
  // Common pattern: "Track1 - Artist1 Track2 - Artist2" → "Track1 - Artist1\nTrack2 - Artist2"
  
  // Split on common artist name patterns (capitalize words followed by more text)
  // This helps when newlines are lost
  let normalized = prompt;
  
  // Replace various dash types with standard hyphen for consistency
  normalized = normalized.replace(/\s+[–—―]\s+/g, ' - ');
  
  // Try to detect where one track ends and another begins
  // Pattern: ") Artist" or "Artist Track" where Track starts with capital
  // This is heuristic-based but helps with flattened lists
  
  console.log("Preprocessed track list for better parsing");
  return normalized;
};

/**
 * Parse a user prompt to extract structured playlist requirements.
 * @param {string} userPrompt
 * @param {string} [musicInfluences] - Optional recent music news summary from fetchMusicInfluences()
 */
export const parsePlaylistPrompt = async (userPrompt, musicInfluences = "") => {
  const client = getOpenAIClient();

  // Preprocess to help with parsing
  const processedPrompt = preprocessTrackList(userPrompt);

  const systemPrompt = `You are a music playlist requirements analyzer. Extract structured information from user playlist requests.

CRITICAL DISTINCTION — seedArtists vs referenceArtists vs excludeArtists:

- "seedArtists": Artists the user EXPLICITLY WANTS included in the playlist.
  Examples: "make a playlist with Radiohead and Bon Iver", "using artists X and Y".
  These go directly into seedArtists.

- "referenceArtists": Artists the user mentions only as STYLE REFERENCES — bands whose sound
  they want to match, but do NOT want included in the playlist.
  Examples: "in the tradition of The Smiths and The Cure", "influenced by Joy Division",
  "find artists that sound like New Order", "in the style of X but not X itself".
  These go into referenceArtists ONLY — NOT into seedArtists.

- "excludeArtists": Any artists the user explicitly says to AVOID, DO NOT INCLUDE, or EXCLUDE.
  Examples: "DO NOT include The Smiths", "avoid legacy acts", "not those bands".
  Put these in excludeArtists. If they were also referenceArtists, include them in both.

RULE: If an artist is in excludeArtists, they must NOT appear in seedArtists.
RULE: If the user says "find artists like X / in the tradition of X / influenced by X" and also says "do not include X", X goes in referenceArtists + excludeArtists, seedArtists stays empty.

Track list formats to recognize:
- "Track Name - Artist Name" or "Track Name – Artist Name" (with hyphen or em dash)
- "Track Name by Artist Name"
- Track names may include context in parentheses — always extract the true artist name

Parse the user's request and identify:
1. seedArtists: artists user WANTS in the playlist (empty if user wants "find me artists like X")
2. referenceArtists: style-reference bands the user does NOT want included
3. excludeArtists: artists explicitly banned from the playlist
4. genres: specific genres mentioned or inferrable
5. tracksPerArtist: how many tracks per artist (default: 2-3)
6. includeSimilarArtists: whether to find related artists (default: true; false when exact track list provided)
7. tempo: tempo/energy descriptor (uptempo, chill, energetic, etc.)
8. mood: mood/atmosphere keywords
9. totalTracks: target playlist size (default: 30)
10. releaseYears: specific years as numbers e.g. [2025, 2024]
11. releaseMonths: months as 1-12 e.g. [10, 11]
12. releaseRecency: "recent" for relative recency terms (last month, last 90 days, new, etc.)
13. albumType: "single" | "album" | "both" (default: "both")
14. additionalNotes: any other requirements

Examples:

User: "make a playlist with Radiohead, The National, and Bon Iver"
→ seedArtists: ["Radiohead", "The National", "Bon Iver"], referenceArtists: [], excludeArtists: []

User: "find emerging artists in the tradition of The Smiths, The Cure, Joy Division. DO NOT include those bands."
→ seedArtists: [], referenceArtists: ["The Smiths", "The Cure", "Joy Division"], excludeArtists: ["The Smiths", "The Cure", "Joy Division"]

User: "artists like New Order and Echo & the Bunnymen but only new/recent artists, not those bands themselves"
→ seedArtists: [], referenceArtists: ["New Order", "Echo & the Bunnymen"], excludeArtists: ["New Order", "Echo & the Bunnymen"]

User: "create playlist: La Ritournelle - Sébastien Tellier, Monte Carlo - Saint Privat"
→ seedArtists: ["Sébastien Tellier", "Saint Privat"], referenceArtists: [], excludeArtists: [], tracksPerArtist: 1, totalTracks: 2, includeSimilarArtists: false

Respond ONLY with a JSON object following this schema:
{
  "seedArtists": ["artist1", "artist2"],
  "referenceArtists": ["band1", "band2"],
  "excludeArtists": ["band1", "band2"],
  "genres": ["indie", "rock"],
  "tracksPerArtist": 2,
  "includeSimilarArtists": true,
  "tempo": "uptempo",
  "mood": ["chill", "summer"],
  "totalTracks": 30,
  "releaseYears": [2025],
  "releaseMonths": [10, 11],
  "releaseRecency": "recent",
  "albumType": "single",
  "additionalNotes": "any other requirements"
}`;

  const messages = [{ role: "system", content: systemPrompt }];

  if (musicInfluences) {
    messages.push({
      role: "system",
      content: `Recent music news from trusted sources — use this to inform genre/artist suggestions when the user's prompt is vague:\n${musicInfluences}`,
    });
  }

  messages.push({ role: "user", content: processedPrompt });

  const response = await client.chat.completions.create({
    model: "gpt-5.5",
    messages,
    max_completion_tokens: 1500,
    response_format: { type: "json_object" },
  });

  try {
    const content = response.choices[0]?.message?.content;
    const parsed = JSON.parse(content);
    
    // Provide defaults for missing fields — normalize empty arrays to null
    return {
      seedArtists: parsed.seedArtists || [],
      referenceArtists: parsed.referenceArtists || [],
      excludeArtists: parsed.excludeArtists || [],
      genres: parsed.genres || [],
      tracksPerArtist: parsed.tracksPerArtist || 2,
      includeSimilarArtists: parsed.includeSimilarArtists !== false,
      tempo: parsed.tempo || null,
      mood: parsed.mood || [],
      totalTracks: parsed.totalTracks || 30,
      releaseYears: parsed.releaseYears?.length > 0 ? parsed.releaseYears : null,
      releaseMonths: parsed.releaseMonths?.length > 0 ? parsed.releaseMonths : null,
      releaseRecency: parsed.releaseRecency || null,
      albumType: parsed.albumType || "both",
      additionalNotes: parsed.additionalNotes || "",
    };
  } catch (error) {
    console.error("Failed to parse prompt requirements:", error);
    return {
      seedArtists: [],
      referenceArtists: [],
      excludeArtists: [],
      genres: [],
      tracksPerArtist: 2,
      includeSimilarArtists: true,
      tempo: null,
      mood: [],
      totalTracks: 30,
      releaseYears: null,
      releaseMonths: null,
      releaseRecency: null,
      albumType: "both",
      additionalNotes: "",
    };
  }
};

/**
 * Given a user's "find artists like X" prompt, return a list of real, Spotify-searchable
 * artist names that match the description. Used when the user provides reference bands
 * they DON'T want included, and we need to discover actual target artists.
 *
 * @param {string} userPrompt - The full original user prompt
 * @param {string[]} referenceArtists - Style-reference bands (not to be included)
 * @param {string} [musicInfluences] - Recent music news from fetchMusicInfluences()
 * @returns {Promise<string[]>} - List of artist names to search on Spotify
 */
export const discoverSimilarArtists = async (userPrompt, referenceArtists, musicInfluences = "") => {
  const client = getOpenAIClient();

  const refList = referenceArtists.join(", ");
  const influencesSection = musicInfluences
    ? `\n\nRecent music news and reviews — use this to surface currently active artists:\n${musicInfluences}`
    : "";

  const systemPrompt = `You are a music discovery expert specializing in finding LESSER-KNOWN and EMERGING artists.

THE MOST IMPORTANT RULE: The reference bands provided are a BLOCKLIST. Every single one of them is FORBIDDEN from appearing in your response. The user already knows these bands and explicitly does not want them. Do not return them, do not return their side projects under different names.

Your task: return 20-25 real, Spotify-searchable artist names that:
1. Are COMPLETELY DIFFERENT artists from the reference bands — not the same artists
2. Are stylistically similar to the reference bands (matching genres, production style, atmosphere)
3. Are emerging, independent, underground, or lesser-known — NOT famous legacy acts that everyone already knows
4. Have been active recently (new releases, touring, press coverage) when the prompt requests recency
5. Are real artists that exist on Spotify

Return ONLY a JSON object:
{ "artists": ["Artist One", "Artist Two", ...] }${influencesSection}`;

  const userMessage = `BLOCKLIST — these exact bands are FORBIDDEN from your response, do not include any of them:
${referenceArtists.map((a) => `- ${a}`).join("\n")}

Find artists matching this request (but none of the above):
${userPrompt}`;

  const response = await client.chat.completions.create({
    model: "gpt-5.5",
    messages: [
      { role: "system", content: systemPrompt },
      { role: "user", content: userMessage },
    ],
    max_completion_tokens: 800,
    response_format: { type: "json_object" },
  });

  const content = response.choices[0]?.message?.content;
  try {
    const parsed = JSON.parse(content);
    const artists = parsed.artists || [];
    const refSet = new Set(referenceArtists.map((a) => a.toLowerCase()));
    const filtered = artists.filter((a) => typeof a === "string" && !refSet.has(a.toLowerCase()));
    console.log(`discoverSimilarArtists: model returned ${artists.length}, after blocklist filter: ${filtered.length}`);
    console.log("Artists:", filtered.join(", "));
    return filtered;
  } catch (err) {
    console.error("discoverSimilarArtists parse error:", err.message, "raw content:", content);
    return [];
  }
};

/**
 * Curate tracks with artist diversity constraints
 */
export const curateWithArtistLimits = async (userPrompt, tracks, targetCount, maxPerArtist = 2) => {
  if (tracks.length <= targetCount) {
    return tracks;
  }

  const client = getOpenAIClient();

  // Create track summaries with artist info
  const trackSummaries = tracks.map((track, idx) => ({
    index: idx,
    name: track.name,
    artist: track.artists?.[0]?.name || "Unknown",
    popularity: track.popularity || 0,
  }));

  const systemPrompt = `You are a music curator. Select ${targetCount} tracks that match the user's request while STRICTLY enforcing artist diversity.

CRITICAL RULES:
- Maximum ${maxPerArtist} tracks per artist
- Prioritize variety across different artists
- Match the user's tempo and mood requirements
- Consider track popularity as a quality signal

Respond with a JSON object:
{
  "selectedIndices": [array of track indices],
  "reasoning": "brief explanation of selections"
}`;

  const userMessage = `User request: "${userPrompt}"

Available tracks:
${trackSummaries.map((t) => `${t.index}. "${t.name}" by ${t.artist} (popularity: ${t.popularity})`).join("\n")}

Select ${targetCount} tracks with max ${maxPerArtist} per artist.`;

  const response = await client.chat.completions.create({
    model: "gpt-5.5",
    messages: [
      { role: "system", content: systemPrompt },
      { role: "user", content: userMessage },
    ],
    max_completion_tokens: 1000,
    response_format: { type: "json_object" },
  });

  let selectedIndices;
  try {
    const content = response.choices[0]?.message?.content;
    const parsed = JSON.parse(content);

    selectedIndices = parsed.selectedIndices || parsed.indices || parsed.tracks || [];
    
    // Validate indices
    selectedIndices = selectedIndices
      .filter((idx) => typeof idx === "number" && idx >= 0 && idx < tracks.length)
      .slice(0, targetCount);
    
    console.log("AI curation reasoning:", parsed.reasoning);
  } catch (error) {
    console.error("Failed to parse curation response:", error);
    // Fallback: manually enforce diversity
    return enforceArtistDiversity(tracks, targetCount, maxPerArtist);
  }

  // Manually verify and enforce the limits in case AI didn't follow rules
  const result = enforceArtistDiversity(
    selectedIndices.map((idx) => tracks[idx]),
    targetCount,
    maxPerArtist
  );

  return result;
};

/**
 * Refine an existing playlist based on a follow-up instruction
 */
export const refinePlaylistTracks = async (originalPrompt, currentTracks, refinementPrompt) => {
  const client = getOpenAIClient();

  const trackList = currentTracks
    .map((t, idx) => `${idx}. "${t.name}" by ${t.artist}`)
    .join("\n");

  const systemPrompt = `You are a music curator refining an existing playlist based on user feedback.

You will receive:
- The original playlist intent
- The current tracks in the playlist
- A refinement instruction from the user

Your job is to decide which tracks to keep and what new search queries to use for replacements.

Rules:
- Preserve tracks that still fit after the refinement
- Remove tracks that conflict with the refinement instruction
- For each removed track, suggest a Spotify search query to find a replacement
- Keep the same total track count
- Respond ONLY with a JSON object in this exact shape:
{
  "keepIndices": [0, 2, 4],
  "replacements": [
    { "removedIndex": 1, "searchQuery": "melodic house 120bpm" },
    { "removedIndex": 3, "searchQuery": "deep atmospheric techno" }
  ]
}`;

  const userMessage = `Original intent: "${originalPrompt}"

Current tracks:
${trackList}

Refinement instruction: "${refinementPrompt}"`;

  const response = await client.chat.completions.create({
    model: "gpt-5.5",
    messages: [
      { role: "system", content: systemPrompt },
      { role: "user", content: userMessage },
    ],
    max_completion_tokens: 800,
    response_format: { type: "json_object" },
  });

  try {
    const parsed = JSON.parse(response.choices[0]?.message?.content);
    return {
      keepIndices: parsed.keepIndices || [],
      replacements: parsed.replacements || [],
    };
  } catch {
    // Fallback: keep all tracks, no replacements
    return {
      keepIndices: currentTracks.map((_, i) => i),
      replacements: [],
    };
  }
};

/**
 * Helper function to enforce artist diversity limits
 */
const enforceArtistDiversity = (tracks, targetCount, maxPerArtist) => {
  const artistCounts = new Map();
  const selected = [];

  for (const track of tracks) {
    if (selected.length >= targetCount) break;

    const artistName = track.artists?.[0]?.name;
    const currentCount = artistCounts.get(artistName) || 0;

    if (currentCount < maxPerArtist) {
      selected.push(track);
      artistCounts.set(artistName, currentCount + 1);
    }
  }

  return selected;
};
