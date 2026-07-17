/**
 * Music sites used as influences for playlist generation.
 * Each site needs a name, rssUrl (preferred), or scrapeUrl + CSS selector for fallback.
 * To add a site: duplicate an entry, update name/rssUrl, set enabled: true.
 */
export const MUSIC_SITES = [
  {
    name: "Pitchfork",
    rssUrl: "https://pitchfork.com/rss/news/",
    enabled: true,
  },
  {
    name: "NME",
    rssUrl: "https://www.nme.com/feed",
    enabled: true,
  },
  {
    name: "Stereogum",
    rssUrl: "https://www.stereogum.com/feed/",
    enabled: true,
  },
  {
    name: "The Line of Best Fit",
    rssUrl: "https://www.thelineofbestfit.com/rss",
    enabled: true,
  },
  {
    name: "BrooklynVegan",
    rssUrl: "https://www.brooklynvegan.com/feed/",
    enabled: true,
  },
  {
    name: "Bandcamp Daily",
    rssUrl: "https://daily.bandcamp.com/feed",
    enabled: true,
  },
  {
    name: "Resident Advisor",
    rssUrl: "https://ra.co/feed",
    enabled: true,
  },
  {
    name: "Under the Radar",
    rssUrl: "https://www.undertheradarmag.com/rss",
    enabled: true,
  },
  {
    name: "Earmilk",
    rssUrl: "https://earmilk.com/feed/",
    enabled: true,
  },
  {
    name: "Indie Shuffle",
    rssUrl: "https://www.indieshuffle.com/feed/",
    enabled: true,
  },
  {
    name: "Clash",
    rssUrl: "https://www.clashmusic.com/feed/",
    enabled: true,
  },
  {
    name: "Ones To Watch",
    rssUrl: "https://www.onestowatch.com/en/blog.rss",
    enabled: true,
  },
  {
    name: "EDM.com",
    rssUrl: "https://edm.com/.rss/full/",
    enabled: true,
  },

  // Optional extras
  {
    name: "Consequence",
    rssUrl: "https://consequence.net/feed/",
    enabled: false,
  },
  {
    name: "DIY Magazine",
    rssUrl: "https://diymag.com/rss",
    enabled: false,
  },
  {
    name: "The FADER",
    rssUrl: "https://www.thefader.com/rss",
    enabled: false,
  },
];
