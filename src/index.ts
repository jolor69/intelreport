import type { Env } from "./types";
import { fetchApifyArticles, normalizeApifyArticles } from "./providers/apify";
import { upsertArticles, searchArticles } from "./db/articles";
import { getReport, listReports } from "./db/reports";
import { generateReport } from "./report/pipeline";
import { checkUsername } from "./providers/social";
import { jsonResponse } from "./util/dedupe";

const ALLOWED_ORIGIN = "*";

function corsHeaders(): Record<string, string> {
  return {
    "Access-Control-Allow-Origin": ALLOWED_ORIGIN,
    "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
    "Access-Control-Allow-Headers": "content-type, x-admin-key, x-report-key",
  };
}

function withCors(res: Response): Response {
  const headers = new Headers(res.headers);
  const cors = corsHeaders();
  for (const key in cors) {
    headers.set(key, cors[key]);
  }
  return new Response(res.body, { status: res.status, headers });
}

function requireAdmin(req: Request, env: Env): Response | null {
  const key = req.headers.get("x-admin-key");
  if (!env.ADMIN_KEY || key !== env.ADMIN_KEY) {
    return jsonResponse({ error: "unauthorized" }, 401);
  }
  return null;
}

function requireReport(req: Request, env: Env): Response | null {
  const key = req.headers.get("x-report-key");
  if (!env.REPORT_KEY || key !== env.REPORT_KEY) {
    return jsonResponse({ error: "unauthorized", message: "Valid report key required to generate reports. Reading past reports requires no key." }, 401);
  }
  return null;
}

export default {
  async fetch(req: Request, env: Env): Promise<Response> {
    const url = new URL(req.url);
    const { pathname } = url;

    if (req.method === "OPTIONS") {
      return new Response(null, { status: 204, headers: corsHeaders() });
    }

    try {
      if (pathname === "/api/health") {
        return withCors(jsonResponse({ status: "ok" }));
      }

      // POST /api/admin/ingest/run  { "q": "...", "pageSize": 20 }
      // Source: Apify Indonesian News Actor (nadpra/indonews). Replaces
      // newsdata.io entirely — full article body text, not truncated
      // snippets. Takes 10-60s since it waits for the Apify run to finish.
      // NOTE: "maxArticles" is accepted as a backward-compatible alias for
      // "pageSize" since earlier curl commands/frontend used that name —
      // the real Apify field (verified live in Apify Console) is pageSize.
      if (pathname === "/api/admin/ingest/run" && req.method === "POST") {
        const authFail = requireAdmin(req, env);
        if (authFail) return withCors(authFail);

        const body = (await req.json()) as {
          q?: string;
          pageSize?: number;
          maxArticles?: number; // legacy alias
        };
        if (!body.q) return withCors(jsonResponse({ error: "q is required" }, 400));

        const items = await fetchApifyArticles(env, {
          q: body.q,
          pageSize: body.pageSize ?? body.maxArticles,
        });
        const normalized = await normalizeApifyArticles(items);
        const result = await upsertArticles(env, normalized);

        return withCors(
          jsonResponse({
            fetched: items.length,
            ...result,
          })
        );
      }

      // GET /api/articles/search?q=...&limit=10
      if (pathname === "/api/articles/search" && req.method === "GET") {
        const q = url.searchParams.get("q");
        if (!q) return withCors(jsonResponse({ error: "q query param is required" }, 400));
        const limit = Math.min(Number(url.searchParams.get("limit") ?? 20), 50);
        const results = await searchArticles(env, q, limit);
        return withCors(jsonResponse({ count: results.length, results }));
      }

      // POST /api/reports  { "subject_name": "...", "query": "...", "max_articles": 8 }
      // Requires x-report-key header. Reading reports (GET) remains open.
      if (pathname === "/api/reports" && req.method === "POST") {
        const reportAuthFail = requireReport(req, env);
        if (reportAuthFail) return withCors(reportAuthFail);

        const body = (await req.json()) as {
          subject_name?: string;
          query?: string;
          max_articles?: number;
          username?: string;
        };
        if (!body.subject_name) {
          return withCors(jsonResponse({ error: "subject_name is required" }, 400));
        }
        const result = await generateReport(env, {
          subjectName: body.subject_name,
          query: body.query ?? `Generate a profile and risk report on ${body.subject_name}`,
          maxArticles: body.max_articles,
          username: body.username,
        });
        return withCors(jsonResponse(result, result.status === "failed" ? 502 : 200));
      }

      // POST /api/social-search  { "username": "..." }
      // Ungated (no admin/report key) — costs no LLM tokens or ingestion
      // budget, just outbound subrequests to ~50 external sites. The
      // username format check below is load-bearing: it's what stops this
      // endpoint being used as an open fetch proxy via {username}
      // substitution into the site URL templates.
      if (pathname === "/api/social-search" && req.method === "POST") {
        const body = (await req.json()) as { username?: string };
        const username = (body.username ?? "").trim();
        if (!username) {
          return withCors(jsonResponse({ error: "username is required" }, 400));
        }
        if (!/^[a-zA-Z0-9._-]{1,50}$/.test(username)) {
          return withCors(jsonResponse({ error: "invalid username format" }, 400));
        }
        const result = await checkUsername(username);
        return withCors(jsonResponse(result));
      }

      // GET /api/reports?limit=20
      if (pathname === "/api/reports" && req.method === "GET") {
        const limit = Math.min(Number(url.searchParams.get("limit") ?? 20), 100);
        const results = await listReports(env, limit);
        return withCors(jsonResponse({ count: results.length, results }));
      }

      // GET /api/reports/:id
      const reportMatch = pathname.match(/^\/api\/reports\/([a-zA-Z0-9_-]+)$/);
      if (reportMatch && req.method === "GET") {
        const report = await getReport(env, reportMatch[1]);
        if (!report) return withCors(jsonResponse({ error: "not found" }, 404));
        return withCors(
          jsonResponse({
            ...report,
            report_json: report.report_json ? JSON.parse(report.report_json) : null,
            article_ids: report.article_ids_json ? JSON.parse(report.article_ids_json) : [],
            wikipedia: report.wikipedia_json ? JSON.parse(report.wikipedia_json) : null,
            social: report.social_json ? JSON.parse(report.social_json) : null,
          })
        );
      }

      return withCors(jsonResponse({ error: "not found" }, 404));
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      return withCors(jsonResponse({ error: "internal_error", message }, 500));
    }
  },
};
