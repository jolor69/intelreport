// Wikipedia background context provider.
// Uses the MediaWiki REST API — no key required, no rate limit for
// reasonable single-subject lookups. Fetches English first (more
// complete for most public figures), falls back to Indonesian
// (better for regional/local Indonesian subjects).
//
// IMPORTANT TRUST LEVEL NOTE:
// Wikipedia content is a secondary source. It is community-edited,
// variable in citation quality, and may be outdated. It is passed
// to the model in a SEPARATE block from news evidence, with explicit
// instructions that it must NOT be cited using the same article_id
// system as news articles. The model is told to use it only for
// background context, labelled as Wikipedia-sourced.

export interface WikipediaResult {
  found: boolean;
  language: "en" | "id" | null;
  title: string | null;
  extract: string | null;
  url: string | null;
  lastModified: string | null;
}

interface WikiSummaryResponse {
  title?: string;
  extract?: string;
  content_urls?: {
    desktop?: { page?: string };
  };
  timestamp?: string;
  type?: string;
}

async function fetchWikiSummary(
  lang: "en" | "id",
  subjectName: string
): Promise<WikipediaResult> {
  // Encode subject name for URL — spaces become underscores per MediaWiki convention
  const encoded = encodeURIComponent(subjectName.trim().replace(/\s+/g, "_"));
  const url = `https://${lang}.wikipedia.org/api/rest_v1/page/summary/${encoded}`;

  try {
    const res = await fetch(url, {
      headers: {
        // MediaWiki asks for a descriptive User-Agent
        "User-Agent": "IntelReportApp/1.0 (research tool; contact: ai.neulab.inc@gmail.com)",
      },
    });

    if (res.status === 404) {
      return { found: false, language: null, title: null, extract: null, url: null, lastModified: null };
    }

    if (!res.ok) {
      return { found: false, language: null, title: null, extract: null, url: null, lastModified: null };
    }

    const data = (await res.json()) as WikiSummaryResponse;

    // MediaWiki returns disambiguation pages as type "disambiguation" —
    // these have no useful extract, treat as not found
    if (data.type === "disambiguation" || !data.extract || data.extract.trim().length < 50) {
      return { found: false, language: null, title: null, extract: null, url: null, lastModified: null };
    }

    return {
      found: true,
      language: lang,
      title: data.title ?? subjectName,
      extract: data.extract,
      url: data.content_urls?.desktop?.page ?? `https://${lang}.wikipedia.org/wiki/${encoded}`,
      lastModified: data.timestamp ?? null,
    };
  } catch {
    return { found: false, language: null, title: null, extract: null, url: null, lastModified: null };
  }
}

export async function fetchWikipediaContext(subjectName: string): Promise<WikipediaResult> {
  // Try English first
  const enResult = await fetchWikiSummary("en", subjectName);
  if (enResult.found) return enResult;

  // Fall back to Indonesian Wikipedia
  const idResult = await fetchWikiSummary("id", subjectName);
  if (idResult.found) return idResult;

  // Neither found — return empty result, pipeline continues without Wikipedia
  return { found: false, language: null, title: null, extract: null, url: null, lastModified: null };
}
