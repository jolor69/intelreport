// Social media username presence provider — Sherlock-inspired
// (https://github.com/sherlock-project/sherlock), but deliberately scoped
// down for the Workers runtime: no DOM/cheerio available here, so unlike
// Sherlock's ~400-site list (many detected via HTML body-text matching),
// this checks a smaller curated list using HTTP status codes only.
//
// SCOPE LIMITATION, ON PURPOSE: several very popular platforms
// (Twitter/X, Instagram's web profile page, TikTok, YouTube, LinkedIn,
// Facebook, Pinterest, Telegram, Venmo, Spotify) are client-side rendered
// SPAs that return HTTP 200 for both existing and non-existing usernames —
// the "not found" state only shows up in JS-rendered page content, which
// this status-code-only checker cannot see. They are excluded rather than
// included with unreliable results. Site behavior also drifts over time;
// treat this list as a starting point to revisit periodically, not a
// permanent guarantee.
//
// TRUST LEVEL: like wikipedia.ts, this is a secondary/background signal,
// not evidence. A "found" hit means "a profile matching this username
// exists" — NOT that it belongs to any particular person. Username
// collisions across strangers are common.

export type SocialDetectionMethod = "status" | "status_redirect";

export interface SocialSiteDef {
  name: string;
  urlTemplate: string; // "{username}" gets replaced with the encoded username
  method: SocialDetectionMethod;
  requestMethod?: "HEAD" | "GET"; // default GET — some sites 403/405 on HEAD
  headers?: Record<string, string>;
  // Only for method "status_redirect": fetched with redirect:"manual"; a
  // 3xx whose Location contains one of these substrings means "not found".
  // Any other 3xx (or a 2xx) means "found".
  notFoundLocationIncludes?: string[];
}

// Every entry below was empirically verified (not just assumed from
// memory) to discriminate correctly: a real account returns 200/found,
// and a random nonsense username returns a non-200 "not found" status
// from the SAME URL template. Candidates that returned 200 for both a
// real and a made-up username (soft-404 — status-code detection cannot
// distinguish them) were deliberately left out: PyPI, ArtStation, Imgur,
// Dailymotion, Hashnode, HackerRank, Codeforces, CodeChef, Replit,
// AniList, Trakt, Slideshare. Candidates that returned a non-200 for
// BOTH real and fake usernames (bot-blocked/WAF'd rather than genuinely
// discriminating) were also left out: Reddit, HackerNews, Unsplash.
// Medium was dropped after the fact — it discriminated correctly in an
// isolated check but produced a false positive for a random username
// once queried at volume alongside the rest of the list, indicating
// flaky/rate-limit-dependent soft-404 behavior not worth the false
// positive risk.
// Site behavior drifts over time — re-verify periodically rather than
// trusting this list indefinitely.
export const SOCIAL_SITES: SocialSiteDef[] = [
  { name: "GitHub", urlTemplate: "https://github.com/{username}", method: "status" },
  { name: "GitLab", urlTemplate: "https://gitlab.com/{username}", method: "status" },
  { name: "Bitbucket", urlTemplate: "https://bitbucket.org/{username}/", method: "status" },
  { name: "Docker Hub", urlTemplate: "https://hub.docker.com/v2/users/{username}/", method: "status" },
  { name: "npm", urlTemplate: "https://www.npmjs.com/~{username}", method: "status" },
  { name: "Keybase", urlTemplate: "https://keybase.io/{username}", method: "status" },
  { name: "CodePen", urlTemplate: "https://codepen.io/{username}", method: "status" },
  { name: "Behance", urlTemplate: "https://www.behance.net/{username}", method: "status" },
  { name: "Dribbble", urlTemplate: "https://dribbble.com/{username}", method: "status" },
  { name: "DeviantArt", urlTemplate: "https://www.deviantart.com/{username}", method: "status" },
  { name: "Flickr", urlTemplate: "https://www.flickr.com/people/{username}", method: "status" },
  { name: "Vimeo", urlTemplate: "https://vimeo.com/{username}", method: "status" },
  { name: "Mixcloud", urlTemplate: "https://www.mixcloud.com/{username}/", method: "status" },
  { name: "SoundCloud", urlTemplate: "https://soundcloud.com/{username}", method: "status" },
  { name: "Last.fm", urlTemplate: "https://www.last.fm/user/{username}", method: "status" },
  { name: "Dev.to", urlTemplate: "https://dev.to/{username}", method: "status" },
  { name: "HackerOne", urlTemplate: "https://hackerone.com/{username}", method: "status" },
  { name: "LeetCode", urlTemplate: "https://leetcode.com/{username}/", method: "status" },
  { name: "Kaggle", urlTemplate: "https://www.kaggle.com/{username}", method: "status" },
  { name: "Scratch", urlTemplate: "https://scratch.mit.edu/users/{username}/", method: "status" },
  { name: "Chess.com", urlTemplate: "https://www.chess.com/member/{username}", method: "status" },
  { name: "Lichess", urlTemplate: "https://lichess.org/@/{username}", method: "status" },
  { name: "MyAnimeList", urlTemplate: "https://myanimelist.net/profile/{username}", method: "status" },
  { name: "Letterboxd", urlTemplate: "https://letterboxd.com/{username}/", method: "status" },
  { name: "TradingView", urlTemplate: "https://www.tradingview.com/u/{username}/", method: "status" },
  { name: "SourceForge", urlTemplate: "https://sourceforge.net/u/{username}/", method: "status" },
  { name: "Launchpad", urlTemplate: "https://launchpad.net/~{username}", method: "status" },
  { name: "RubyGems", urlTemplate: "https://rubygems.org/profiles/{username}", method: "status" },
  { name: "Packagist", urlTemplate: "https://packagist.org/users/{username}/", method: "status" },
  { name: "OpenStreetMap", urlTemplate: "https://www.openstreetmap.org/user/{username}", method: "status" },
  { name: "Wattpad", urlTemplate: "https://www.wattpad.com/user/{username}", method: "status" },
  { name: "Redbubble", urlTemplate: "https://www.redbubble.com/people/{username}", method: "status" },
  { name: "Issuu", urlTemplate: "https://issuu.com/{username}", method: "status" },
  { name: "About.me", urlTemplate: "https://about.me/{username}", method: "status" },
  { name: "Speedrun.com", urlTemplate: "https://www.speedrun.com/user/{username}", method: "status" },
  { name: "WordPress.org profile", urlTemplate: "https://profiles.wordpress.org/{username}/", method: "status" },
];

export interface SocialHit {
  site: string;
  url: string;
  exists: boolean;
  httpStatus: number | null;
  checkedAt: string;
  error?: string;
}

export interface SocialSearchResult {
  username: string;
  hits: SocialHit[];
  checkedCount: number;
  foundCount: number;
}

const REQUEST_TIMEOUT_MS = 6000;
// Chunked, not fully parallel — keeps concurrent outbound subrequests
// bounded (Workers subrequest limits) and is more polite to the ~50
// external sites being hit per search.
const BATCH_SIZE = 10;

async function checkSite(site: SocialSiteDef, username: string): Promise<SocialHit> {
  const url = site.urlTemplate.replace("{username}", encodeURIComponent(username));
  const checkedAt = new Date().toISOString();

  try {
    const res = await fetch(url, {
      method: site.requestMethod ?? "GET",
      redirect: site.method === "status_redirect" ? "manual" : "follow",
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
      headers: {
        "User-Agent": "Mozilla/5.0 (compatible; IntelReportApp/1.0; +ai.neulab.inc@gmail.com)",
        ...site.headers,
      },
    });

    if (site.method === "status_redirect" && res.status >= 300 && res.status < 400) {
      const loc = res.headers.get("location") ?? "";
      const isNotFoundRedirect = (site.notFoundLocationIncludes ?? []).some((s) => loc.includes(s));
      return { site: site.name, url, exists: !isNotFoundRedirect, httpStatus: res.status, checkedAt };
    }

    return { site: site.name, url, exists: res.status === 200, httpStatus: res.status, checkedAt };
  } catch (err) {
    return {
      site: site.name,
      url,
      exists: false,
      httpStatus: null,
      checkedAt,
      error: err instanceof Error ? err.message : String(err),
    };
  }
}

export async function checkUsername(username: string): Promise<SocialSearchResult> {
  const clean = username.trim();
  const hits: SocialHit[] = [];

  for (let i = 0; i < SOCIAL_SITES.length; i += BATCH_SIZE) {
    const batch = SOCIAL_SITES.slice(i, i + BATCH_SIZE);
    const settled = await Promise.allSettled(batch.map((s) => checkSite(s, clean)));
    for (const r of settled) {
      // checkSite never throws, but guard defensively rather than trusting that.
      if (r.status === "fulfilled") hits.push(r.value);
    }
  }

  return {
    username: clean,
    hits,
    checkedCount: hits.length,
    foundCount: hits.filter((h) => h.exists).length,
  };
}
