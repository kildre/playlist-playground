import fetch from "node-fetch";
import { MUSIC_SITES } from "../config/musicSites.js";

const RSS_FETCH_TIMEOUT_MS = 5000;
const MAX_ITEMS_PER_SITE = 10;

/**
 * Minimal RSS XML parser — avoids a heavy dependency.
 * Extracts <title> and <description> text from each <item>.
 */
function parseRssItems(xml) {
  const items = [];
  const itemRegex = /<item[^>]*>([\s\S]*?)<\/item>/gi;
  const titleRegex = /<title[^>]*><!\[CDATA\[([\s\S]*?)\]\]>|<title[^>]*>([\s\S]*?)<\/title>/i;
  const descRegex =
    /<description[^>]*><!\[CDATA\[([\s\S]*?)\]\]>|<description[^>]*>([\s\S]*?)<\/description>/i;

  let itemMatch;
  while ((itemMatch = itemRegex.exec(xml)) !== null) {
    const block = itemMatch[1];
    const titleMatch = titleRegex.exec(block);
    const descMatch = descRegex.exec(block);

    const title = (titleMatch?.[1] ?? titleMatch?.[2] ?? "").trim();
    const desc = (descMatch?.[1] ?? descMatch?.[2] ?? "")
      .replace(/<[^>]+>/g, " ") // strip HTML tags
      .replace(/\s+/g, " ")
      .trim()
      .slice(0, 200);

    if (title) items.push({ title, description: desc });
    if (items.length >= MAX_ITEMS_PER_SITE) break;
  }

  return items;
}

/**
 * Fetch and parse a single RSS feed. Returns [] on any error so one
 * bad site never breaks the whole request.
 */
async function fetchSiteFeed(site) {
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), RSS_FETCH_TIMEOUT_MS);

    const res = await fetch(site.rssUrl, {
      signal: controller.signal,
      headers: { "User-Agent": "Mozilla/5.0 (playlist-playground RSS reader)" },
    });
    clearTimeout(timer);

    if (!res.ok) return [];

    const xml = await res.text();
    return parseRssItems(xml);
  } catch {
    return [];
  }
}

/**
 * Fetch music sites in parallel and return a formatted summary string
 * ready to inject into an AI prompt.
 *
 * @param {string[] | undefined} selectedSiteNames
 *   - undefined  → use all sites with enabled:true
 *   - []         → no sites, returns ""
 *   - ["Pitchfork", ...] → only those named sites
 * @returns {Promise<string>}
 */
export async function fetchMusicInfluences(selectedSiteNames) {
  let sites;

  if (selectedSiteNames === undefined) {
    sites = MUSIC_SITES.filter((s) => s.enabled);
  } else if (selectedSiteNames.length === 0) {
    return "";
  } else {
    sites = MUSIC_SITES.filter((s) => selectedSiteNames.includes(s.name));
  }

  if (sites.length === 0) return "";

  const results = await Promise.all(
    sites.map(async (site) => {
      const items = await fetchSiteFeed(site);
      return { site: site.name, items };
    })
  );

  const lines = [];
  for (const { site, items } of results) {
    if (items.length === 0) continue;
    lines.push(`\n[${site}]`);
    for (const item of items) {
      lines.push(`- ${item.title}${item.description ? `: ${item.description}` : ""}`);
    }
  }

  return lines.join("\n");
}

/**
 * Return the list of configured sites (used by the API endpoint).
 */
export function getMusicSites() {
  return MUSIC_SITES.map(({ name, rssUrl, enabled }) => ({ name, rssUrl, enabled }));
}
