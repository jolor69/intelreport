import type { Env, StructuredReport, WikipediaContext, SocialSearchResult } from "../types";
import { newId, nowIso } from "../util/dedupe";

export interface SavedReport {
  id: string;
  subject_name: string;
  query: string | null;
  status: string;
  model: string | null;
  article_ids_json: string | null;
  report_json: string | null;
  report_markdown: string | null;
  wikipedia_json: string | null;
  social_json: string | null;
  flagged_claim_count: number;
  error_message: string | null;
  created_at: string;
}

export async function saveReport(
  env: Env,
  params: {
    subject_name: string;
    query: string | null;
    status: "completed" | "insufficient_evidence" | "failed";
    model: string | null;
    articleIds: string[];
    report?: StructuredReport;
    markdown?: string;
    flaggedClaimCount: number;
    wikipedia?: WikipediaContext;
    social?: SocialSearchResult;
    errorMessage?: string;
  }
): Promise<string> {
  const id = newId("rpt");
  await env.DB.prepare(
    `INSERT INTO reports
     (id, subject_name, query, status, model, article_ids_json, report_json,
      report_markdown, wikipedia_json, social_json, flagged_claim_count, error_message, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  )
    .bind(
      id,
      params.subject_name,
      params.query,
      params.status,
      params.model,
      JSON.stringify(params.articleIds),
      params.report ? JSON.stringify(params.report) : null,
      params.markdown ?? null,
      params.wikipedia ? JSON.stringify(params.wikipedia) : null,
      params.social ? JSON.stringify(params.social) : null,
      params.flaggedClaimCount,
      params.errorMessage ?? null,
      nowIso()
    )
    .run();
  return id;
}

export async function getReport(env: Env, id: string): Promise<SavedReport | null> {
  const row = await env.DB.prepare("SELECT * FROM reports WHERE id = ?")
    .bind(id)
    .first<SavedReport>();
  return row ?? null;
}

export interface ReportListItem {
  id: string;
  subject_name: string;
  status: string;
  flagged_claim_count: number;
  created_at: string;
}

// Deliberately excludes report_json/report_markdown — this is a list view,
// full content is fetched per-report via getReport() to avoid pulling
// potentially large report bodies for a sidebar list.
export async function listReports(env: Env, limit: number): Promise<ReportListItem[]> {
  const { results } = await env.DB.prepare(
    `SELECT id, subject_name, status, flagged_claim_count, created_at
     FROM reports ORDER BY created_at DESC LIMIT ?`
  )
    .bind(limit)
    .all<ReportListItem>();
  return results ?? [];
}
