import { useEffect, useMemo, useState } from "react";
import type { ChangeEvent, FormEvent } from "react";
import type { CreatePlaylistRequest, MusicSite, PlaylistResponse, ArtistAwarePlaylistRequest, RefinePlaylistRequest } from "./lib/api";
import { createArtistAwarePlaylist, createPlaylistFromExactTracks, createPlaylistFromPrompt, fetchMusicSites, refinePlaylist } from "./lib/api";
import "./App.css";

type FormState = {
  prompt: string;
  playlistName: string;
  description: string;
  limit: number;
  useAI: boolean;
};

const promptIdeas = [
  "using artists khruangbin, poolside, polo&pan create an uptempo playlist with 2 songs from each artist",
  "create a 20 song playlist of house music in the 120-130 bpm range",
  "lofi beats for late-night coding sessions",
  "using artists tame impala, mgmt create a psychedelic rock playlist with 3 tracks per artist",
  "deep techno for underground club vibes",
] as const;

const defaultFormState: FormState = {
  prompt: "",
  playlistName: "",
  description: "",
  limit: 25,
  useAI: true,
};

const isLikelyExactTrackListPrompt = (prompt: string) => {
  const normalized = prompt.replace(/[–—―]/g, "-");
  const lines = normalized
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);

  const lower = normalized.toLowerCase();

  if (
    /based on these artists/.test(lower) ||
    /songs?\s+for\s+each/.test(lower) ||
    /tracks?\s+per\s+artist/.test(lower) ||
    /using artists?/.test(lower)
  ) {
    return false;
  }

  if (
    /exact\s+artist\s+and\s+song/.test(lower) ||
    /exact\s+artist\s*[-/]?\s*song/.test(lower) ||
    /artist\s+and\s+song\s+combination/.test(lower) ||
    /exact\s+track\s+list/.test(lower)
  ) {
    return true;
  }

  const dashPairs = lines
    .map((line) => {
      const parts = line.split(/\s-\s/);
      if (parts.length < 2) return null;
      return {
        left: parts[0].trim(),
        right: parts.slice(1).join(" - ").trim(),
      };
    })
    .filter(Boolean) as { left: string; right: string }[];

  const pairLineCount = dashPairs.length;
  if (pairLineCount >= 3) {
    let descriptiveRightCount = 0;
    for (const pair of dashPairs) {
      const right = pair.right;
      const firstChar = right.replace(/^['"(\[]+/, "").trim().charAt(0);
      const startsLowercase = /^[a-z]$/.test(firstChar);
      const commaHeavy = (right.match(/,/g) || []).length >= 1;
      const wordCount = right.split(/\s+/).filter(Boolean).length;
      if (startsLowercase || (commaHeavy && wordCount >= 5)) {
        descriptiveRightCount += 1;
      }
    }

    if (descriptiveRightCount / pairLineCount >= 0.5) {
      return false;
    }

    return true;
  }

  const byPatternCount = lines.filter((line) => /.+\sby\s.+/i.test(line)).length;
  if (byPatternCount >= 3) return true;

  return false;
};

type RequestState = "idle" | "submitting" | "success" | "error";

function App() {
  const [form, setForm] = useState<FormState>(defaultFormState);
  const [status, setStatus] = useState<RequestState>("idle");
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<PlaylistResponse | null>(null);
  const [lastSubmission, setLastSubmission] =
    useState<CreatePlaylistRequest | null>(null);
  const [refinementPrompt, setRefinementPrompt] = useState("");
  const [isRefining, setIsRefining] = useState(false);
  const [refinementHistory, setRefinementHistory] = useState<string[]>([]);
  const [refineError, setRefineError] = useState<string | null>(null);

  const [musicSites, setMusicSites] = useState<MusicSite[]>([]);
  const [selectedSites, setSelectedSites] = useState<string[]>([]);
  const [sitesExpanded, setSitesExpanded] = useState(false);

  useEffect(() => {
    fetchMusicSites().then((sites) => {
      setMusicSites(sites);
      setSelectedSites(sites.filter((s) => s.enabled).map((s) => s.name));
    });
  }, []);

  const isSubmitting = status === "submitting";
  const canSubmit =
    Boolean(form.prompt.trim()) &&
    Boolean(form.playlistName.trim()) &&
    !isSubmitting;

  const isPristine = useMemo(
    () =>
      form.prompt === defaultFormState.prompt &&
      form.playlistName === defaultFormState.playlistName &&
      form.description === defaultFormState.description &&
      form.limit === defaultFormState.limit &&
      form.useAI === defaultFormState.useAI,
    [form]
  );

  const handleInputChange = (
    event: ChangeEvent<HTMLInputElement | HTMLTextAreaElement>
  ) => {
    const { name, value, type } = event.target;
    const checked = (event.target as HTMLInputElement).checked;
    setForm((previous) => ({
      ...previous,
      [name]: type === "checkbox" ? checked : name === "limit" ? Number(value) : value,
    }));
  };

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!canSubmit) {
      return;
    }

    setStatus("submitting");
    setResult(null);
    setError(null);

    try {
      const prompt = form.prompt.trim();
      const exactTrackListRequest = isLikelyExactTrackListPrompt(prompt);
      
      // Detect if prompt contains artist names (simple heuristic)
      const hasArtistKeywords = /\busing artists?\b|\bartists?:\b|\bfrom\b|\bby\b|,.*,/i.test(prompt);
      
      let playlist: PlaylistResponse;

      if (exactTrackListRequest) {
        console.log("Using exact-tracks endpoint");
        playlist = await createPlaylistFromExactTracks({
          trackList: prompt,
          playlistName: form.playlistName.trim(),
          description: form.description.trim() || undefined,
        });
      } else if (hasArtistKeywords) {
        // Use artist-aware endpoint for artist-specific requests
        console.log("Using artist-aware endpoint");
        const payload: ArtistAwarePlaylistRequest = {
          prompt,
          playlistName: form.playlistName.trim(),
          description: form.description.trim() || undefined,
          limit: form.limit,
          selectedSites,
        };
        playlist = await createArtistAwarePlaylist(payload);
      } else {
        // Use standard endpoint for genre/mood/discovery requests
        console.log("Using standard endpoint for discovery");
        const payload: CreatePlaylistRequest = {
          prompt,
          playlistName: form.playlistName.trim(),
          description: form.description.trim() || undefined,
          limit: form.limit,
          useAI: form.useAI,
          selectedSites,
        };
        playlist = await createPlaylistFromPrompt(payload);
      }
      
      setResult(playlist);
      setStatus("success");
      setLastSubmission({
        prompt,
        playlistName: form.playlistName.trim(),
        description: form.description.trim(),
        limit: form.limit,
        useAI: form.useAI,
      });
    } catch (submissionError) {
      const message =
        submissionError instanceof Error
          ? submissionError.message
          : "Unable to generate playlist for that prompt.";
      setError(message);
      setStatus("error");
      setResult(null);
    }
  };

  const applySuggestion = (suggestion: string) => {
    setForm((previous) => ({
      ...previous,
      prompt: suggestion,
    }));
  };

  const handleReset = () => {
    setForm(defaultFormState);
    setResult(null);
    setStatus("idle");
    setError(null);
    setLastSubmission(null);
    setRefinementPrompt("");
    setRefinementHistory([]);
    setRefineError(null);
  };

  const handleRefine = async () => {
    if (!refinementPrompt.trim() || !result?.playlistId || isRefining) return;
    setIsRefining(true);
    setRefineError(null);
    try {
      const payload: RefinePlaylistRequest = {
        playlistId: result.playlistId,
        originalPrompt: lastSubmission?.prompt ?? "",
        currentTracks: result.tracks,
        refinementPrompt: refinementPrompt.trim(),
      };
      const refined = await refinePlaylist(payload);
      setRefinementHistory((prev) => [...prev, refinementPrompt.trim()]);
      setRefinementPrompt("");
      setResult({ ...result, ...refined });
    } catch (err) {
      setRefineError(err instanceof Error ? err.message : "Refinement failed.");
    } finally {
      setIsRefining(false);
    }
  };

  const renderResponseContent = () => {
    if (status === "submitting") {
      return (
        <div className="status-block pending">
          <span className="dot" />
          Generating playlist...
        </div>
      );
    }

    if (status === "error" && error) {
      return <div className="status-block error">{error}</div>;
    }

    if (!result) {
      return (
        <div className="placeholder">
          <p>
            Start by crafting a descriptive prompt. We&apos;ll send it to the
            MCP backend and list the playlist output right here.
          </p>
        </div>
      );
    }

    const totalTracks = result.trackCount ?? result.tracks.length;

    return (
      <div className="playlist-summary">
        <div className="playlist-header">
          <div>
            <p className="eyebrow">Latest generation</p>
            <h3>{lastSubmission?.playlistName || "Generated playlist"}</h3>
            {lastSubmission?.prompt && (
              <p className="prompt-snippet">{lastSubmission.prompt}</p>
            )}
          </div>
          {result.playlistUrl && (
            <a
              className="spotify-link"
              href={result.playlistUrl}
              target="_blank"
              rel="noreferrer"
            >
              Open in Spotify
            </a>
          )}
        </div>
        <div className="playlist-meta">
          <span>
            {totalTracks || 0} curated track
            {totalTracks === 1 ? "" : "s"}
          </span>
          {result.message && <span>{result.message}</span>}
        </div>
        
        {result.requirements && (
          <div className="requirements-info" style={{ marginBottom: '1.5rem', padding: '1rem', background: 'rgba(56, 189, 248, 0.08)', border: '1px solid rgba(56, 189, 248, 0.2)', borderRadius: '8px' }}>
            <h4 style={{ marginBottom: '0.5rem', fontSize: '0.9rem', fontWeight: 600, color: '#e2e8f0' }}>Parsed Requirements:</h4>
            <ul style={{ fontSize: '0.85rem', lineHeight: '1.6', paddingLeft: '1.2rem', color: '#cbd5e1' }}>
              <li><strong style={{ color: '#38bdf8' }}>Seed Artists:</strong> {result.requirements.seedArtists.join(', ')}</li>
              <li><strong style={{ color: '#38bdf8' }}>Tracks per Artist:</strong> {result.requirements.tracksPerArtist}</li>
              <li><strong style={{ color: '#38bdf8' }}>Tempo:</strong> {result.requirements.tempo || 'not specified'}</li>
              <li><strong style={{ color: '#38bdf8' }}>Target Total:</strong> {result.requirements.totalTracks}</li>
            </ul>
          </div>
        )}
        
        {result.artistDistribution && (
          <div className="artist-distribution" style={{ marginBottom: '1.5rem', padding: '1rem', background: 'rgba(34, 197, 94, 0.08)', border: '1px solid rgba(34, 197, 94, 0.2)', borderRadius: '8px' }}>
            <h4 style={{ marginBottom: '0.5rem', fontSize: '0.9rem', fontWeight: 600, color: '#e2e8f0' }}>✅ Artist Distribution:</h4>
            <ul style={{ fontSize: '0.85rem', lineHeight: '1.6', paddingLeft: '1.2rem', display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(200px, 1fr))', gap: '0.3rem', color: '#cbd5e1' }}>
              {Object.entries(result.artistDistribution).map(([artist, count]) => (
                <li key={artist}>
                  <strong style={{ color: '#22c55e' }}>{artist}:</strong> {count} track{count > 1 ? 's' : ''}
                </li>
              ))}
            </ul>
          </div>
        )}
        
        {result.tracks.length > 0 ? (
          <ol className="track-list">
            {result.tracks.map((track, index) => (
              <li className="track-row" key={track.id ?? track.uri ?? index}>
                <div>
                  <p className="track-title">
                    {index + 1}. {track.name}
                  </p>
                  <p className="track-meta">
                    {track.artist} • {track.album}
                  </p>
                </div>
                {track.previewUrl && (
                  <a
                    className="preview-link"
                    href={track.previewUrl}
                    target="_blank"
                    rel="noreferrer"
                  >
                    Preview
                  </a>
                )}
              </li>
            ))}
          </ol>
        ) : (
          <p className="info-callout">
            Spotify did not return any tracks for this prompt.
          </p>
        )}

        {refinementHistory.length > 0 && (
          <div className="refinement-history">
            <p className="eyebrow">Refinement history</p>
            <ol>
              {refinementHistory.map((r, i) => (
                <li key={i}>{r}</li>
              ))}
            </ol>
          </div>
        )}

        <div className="refinement-form">
          <p className="eyebrow">Refine this playlist</p>
          <textarea
            rows={2}
            placeholder='e.g. "make it more melodic" or "remove anything too hard"'
            value={refinementPrompt}
            onChange={(e) => setRefinementPrompt(e.target.value)}
            disabled={isRefining}
          />
          {refineError && <p className="status-block error">{refineError}</p>}
          <button
            type="button"
            onClick={handleRefine}
            disabled={!refinementPrompt.trim() || isRefining}
          >
            {isRefining ? "Refining..." : "Refine"}
          </button>
        </div>
      </div>
    );
  };

  return (
    <div className="app-shell">
      <header className="hero">
        <p className="eyebrow">Smart Playlist Generator</p>
        <h1>Create playlists with AI-powered curation</h1>
        <p>
          <strong>Discover new music:</strong> Describe genres, moods, or BPM ranges. <br/>
          <strong>Artist-specific:</strong> Mention artist names for perfectly balanced playlists with enforced diversity.
        </p>
      </header>
      <main className="layout">
        <section className="panel form-panel">
          <div className="panel-heading">
            <h2>1. Describe your playlist</h2>
            <p>Mention artists for diversity control, or describe genres/moods to discover new music.</p>
          </div>
          <form className="form-grid" onSubmit={handleSubmit}>
            <div className="field">
              <label htmlFor="prompt">
                Prompt<span>Artists OR genre/mood/BPM</span>
              </label>
              <textarea
                id="prompt"
                name="prompt"
                placeholder="With artists: 'using artists khruangbin, poolside create an uptempo playlist with 2 songs each' OR Discovery: 'house music in the 120-130 bpm range'"
                value={form.prompt}
                rows={4}
                onChange={handleInputChange}
              />
            </div>

            <div className="suggestions">
              <span>Need inspiration?</span>
              <div className="suggestion-list">
                {promptIdeas.map((idea) => (
                  <button
                    className="suggestion-button"
                    type="button"
                    key={idea}
                    onClick={() => applySuggestion(idea)}
                  >
                    {idea}
                  </button>
                ))}
              </div>
            </div>

            <div className="field">
              <label htmlFor="playlistName">Playlist name</label>
              <input
                id="playlistName"
                name="playlistName"
                placeholder="Weekend Warmup"
                value={form.playlistName}
                onChange={handleInputChange}
              />
            </div>

            <div className="field">
              <label htmlFor="description">
                Description<span>Optional</span>
              </label>
              <textarea
                id="description"
                name="description"
                rows={2}
                placeholder="Generated automatically based on your prompt."
                value={form.description}
                onChange={handleInputChange}
              />
            </div>

            <div className="field">
              <label htmlFor="limit">
                Track limit<span>{form.limit} tracks (for discovery mode)</span>
              </label>
              <input
                type="number"
                id="limit"
                name="limit"
                min={5}
                max={500}
                step={1}
                value={form.limit}
                onChange={handleInputChange}
              />
              <small>Used when discovering by genre/mood (ignored for artist-specific requests)</small>
            </div>

            <div className="field">
              <label htmlFor="useAI" style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', cursor: 'pointer' }}>
                <input
                  type="checkbox"
                  id="useAI"
                  name="useAI"
                  checked={form.useAI}
                  onChange={handleInputChange}
                  style={{ width: 'auto', cursor: 'pointer' }}
                />
                <span>Use AI for smart curation</span>
              </label>
              <small>GPT-5.5 optimizes search queries and curates tracks (always enabled for artist-specific)</small>
            </div>

            {musicSites.length > 0 && (
              <div className="influences-section">
                <button
                  type="button"
                  className="influences-toggle"
                  onClick={() => setSitesExpanded((v) => !v)}
                >
                  <span className="influences-label">
                    Music influences
                    <span className="influences-badge">
                      {selectedSites.length} / {musicSites.length}
                    </span>
                  </span>
                  <span className="influences-chevron" aria-hidden>
                    {sitesExpanded ? "▲" : "▼"}
                  </span>
                </button>

                {sitesExpanded && (
                  <div className="influences-body">
                    <div className="influences-actions">
                      <button
                        type="button"
                        className="ghost small"
                        onClick={() => setSelectedSites(musicSites.map((s) => s.name))}
                        disabled={selectedSites.length === musicSites.length}
                      >
                        Select all
                      </button>
                      <button
                        type="button"
                        className="ghost small"
                        onClick={() => setSelectedSites([])}
                        disabled={selectedSites.length === 0}
                      >
                        Deselect all
                      </button>
                    </div>
                    <div className="influences-grid">
                      {musicSites.map((site) => {
                        const checked = selectedSites.includes(site.name);
                        return (
                          <label key={site.name} className="site-checkbox">
                            <input
                              type="checkbox"
                              checked={checked}
                              onChange={() =>
                                setSelectedSites((prev) =>
                                  checked
                                    ? prev.filter((n) => n !== site.name)
                                    : [...prev, site.name]
                                )
                              }
                            />
                            <span>{site.name}</span>
                          </label>
                        );
                      })}
                    </div>
                  </div>
                )}
              </div>
            )}

            <div className="form-actions">
              <button type="submit" disabled={!canSubmit}>
                {isSubmitting ? "Generating..." : "Send prompt"}
              </button>
              <button
                type="button"
                className="ghost"
                onClick={handleReset}
                disabled={isSubmitting || (isPristine && !result)}
              >
                Reset
              </button>
            </div>
            {error && (
              <p role="alert" className="form-error">
                {error}
              </p>
            )}
          </form>
        </section>

        <section className="panel response-panel">
          <div className="panel-heading">
            <h2>2. Review the response</h2>
            <p>We surface the backend payload and the curated tracks.</p>
          </div>
          {renderResponseContent()}
        </section>
      </main>
    </div>
  );
}

export default App;
