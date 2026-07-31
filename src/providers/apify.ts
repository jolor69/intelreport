import type { Env } from "../types";
import { computeDedupeHash, normalizeTitleFingerprint, nowIso, newId } from "../util/dedupe";

const ACTOR_ID = "nadpra~indonews";
const MAX_POLL_ATTEMPTS = 12;
const POLL_INTERVAL_MS = 5000;

interface ApifyNewsItem {
  title?: string;
  media_name?: string;
  published_at?: string;
  url?: string;
  image?: string | null;
  emotion?: string;
  sentiment?: string;
  category?: string;
  content?: string;
}

interface ApifyRunResponse {
  data?: {
    id?: string;
    status?: string;
    defaultDatasetId?: string;
  };
}

export interface ApifyIngestParams {
  q: string;
  pageSize?: number;
}

export interface NormalizedArticle {
  id: string;
  source_provider: "apify-indonews";
  external_article_id: null;
  source_name: string | null;
  title: string;
  description: string | null;
  content: string | null;
  url: string;
  image_url: string | null;
  published_at: string | null;
  language: string | null;
  country: string | null;
  category: string | null;
  author: null;
  dedupe_hash: string;
  title_fingerprint: string;
  source_emotion: string | null;
  source_sentiment: string | null;
  created_at: string;
  updated_at: string;
}

async function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export async function fetchApifyArticles(
  env: Env,
  params: ApifyIngestParams
): Promise<ApifyNewsItem[]> {
  const runRes = await fetch(
    `https://api.apify.com/v2/acts/${ACTOR_ID}/runs?token=${env.APIFY_API_TOKEN}`,
    {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        keywords: params.q,
        pageSize: Math.min(params.pageSize ?? 20, 50),
        page: 1,
        sortBy: "relevance",
      }),
    }
  );

  if (!runRes.ok) {
    const body = await runRes.text().catch(() => "");
    throw new Error(`Apify run start failed: ${runRes.status} ${body.slice(0, 300)}`);
  }

  const runData = (await runRes.json()) as ApifyRunResponse;
  const runId = runData.data?.id;
  if (!runId) throw new Error("Apify did not return a run ID");

  let status = runData.data?.status ?? "READY";
  let datasetId = runData.data?.defaultDatasetId ?? "";
  let attempts = 0;

  while (status === "RUNNING" || status === "READY") {
    if (attempts >= MAX_POLL_ATTEMPTS) {
      throw new Error(`Apify run timed out after ${(MAX_POLL_ATTEMPTS * POLL_INTERVAL_MS) / 1000}s`);
    }
    await sleep(POLL_INTERVAL_MS);
    attempts++;

    const statusRes = await fetch(
      `https://api.apify.com/v2/actor-runs/${runId}?token=${env.APIFY_API_TOKEN}`
    );
    const statusData = (await statusRes.json()) as ApifyRunResponse;
    status = statusData.data?.status ?? "FAILED";
    datasetId = statusData.data?.defaultDatasetId ?? datasetId;
  }

  if (status !== "SUCCEEDED") {
    throw new Error(`Apify run finished with non-success status: ${status}`);
  }

  const dataRes = await fetch(
    `https://api.apify.com/v2/datasets/${datasetId}/items?token=${env.APIFY_API_TOKEN}`
  );
  if (!dataRes.ok) {
    const body = await dataRes.text().catch(() => "");
    throw new Error(`Apify dataset fetch failed: ${dataRes.status} ${body.slice(0, 300)}`);
  }

  return (await dataRes.json()) as ApifyNewsItem[];
}

export async function normalizeApifyArticles(
  items: ApifyNewsItem[]
): Promise<NormalizedArticle[]> {
  const out: NormalizedArticle[] = [];
  for (const item of items) {
    const title = (item.title ?? "").trim();
    const url = (item.url ?? "").trim();
    if (!title || !url) continue;

    const dedupe_hash = await computeDedupeHash({
      url,
      title,
      sourceName: item.media_name ?? null,
      publishedAt: item.published_at ?? null,
    });

    const ts = nowIso();
    out.push({
      id: newId("art"),
      source_provider: "apify-indonews",
      external_article_id: null,
      source_name: item.media_name ?? null,
      title,
      description: null,
      content: item.content ?? null,
      url,
      image_url: item.image ?? null,
      published_at: item.published_at ?? null,
      language: "id",
      country: "id",
      category: item.category ?? null,
      author: null,
      dedupe_hash,
      title_fingerprint: normalizeTitleFingerprint(title),
      source_emotion: item.emotion ?? null,
      source_sentiment: item.sentiment ?? null,
      created_at: ts,
      updated_at: ts,
    });
  }
  return out;
}
