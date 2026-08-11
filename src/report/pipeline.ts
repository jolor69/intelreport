import type { Env, StructuredReport, EvidenceItem, WikipediaContext, SocialSearchResult } from "../types";
import { searchArticles } from "../db/articles";
import { saveReport } from "../db/reports";
import { callOpenRouter } from "../llm/openrouter";
import { SYSTEM_PROMPT, buildUserPrompt } from "./prompts";
import { runCitationCheck, renderMarkdown } from "./citationCheck";
import { fetchWikipediaContext } from "../providers/wikipedia";
import { checkUsername } from "../providers/social";
import { truncate } from "../util/dedupe";

// Hard cap, not a suggestion. This is what keeps a single-stage synthesis
// call (no separate per-article summarization pass) inside a Worker's
// request time budget and a sane token cost. If you need broader coverage
// than this, that's the signal to add the summarization stage + Queues
// back in — see README "Deferred from the full PRD".
const MAX_ARTICLES = 8;
const SNIPPET_CHARS = 1200;

export interface GenerateReportParams {
  subjectName: string;
  query: string;
  maxArticles?: number;
  username?: string;
}

export interface GenerateReportResult {
  reportId: string;
  status: "completed" | "insufficient_evidence" | "failed";
  articleCount: number;
  flaggedClaimCount: number;
  wikipediaFound: boolean;
  markdown?: string;
  report?: StructuredReport;
  wikipedia?: WikipediaContext;
  social?: SocialSearchResult;
  errorMessage?: string;
}

function extractJson(raw: string): unknown {
  // Models sometimes wrap JSON in fences despite instructions not to.
  const cleaned = raw.trim().replace(/^```json\s*/i, "").replace(/```$/, "").trim();
  return JSON.parse(cleaned);
}

export async function generateReport(
  env: Env,
  params: GenerateReportParams
): Promise<GenerateReportResult> {
  const cap = Math.min(params.maxArticles ?? MAX_ARTICLES, MAX_ARTICLES);

  // Fetch Wikipedia, news articles, and (if a username was supplied) social
  // presence checks in parallel — no reason to wait for one before starting
  // another. checkUsername never throws (same contract as
  // fetchWikipediaContext), so it's safe to include unguarded here.
  const [articles, wikipedia, social] = await Promise.all([
    searchArticles(env, params.subjectName, cap),
    fetchWikipediaContext(params.subjectName),
    params.username ? checkUsername(params.username) : Promise.resolve(undefined),
  ]);

  if (articles.length === 0) {
    // Even with no news articles, if Wikipedia found something we can still
    // generate a minimal background report rather than failing entirely.
    // But the news-evidence sections will be empty — be honest about that.
    if (!wikipedia.found) {
      const reportId = await saveReport(env, {
        subject_name: params.subjectName,
        query: params.query,
        status: "insufficient_evidence",
        model: null,
        articleIds: [],
        flaggedClaimCount: 0,
        wikipedia,
        social,
      });
      return {
        reportId,
        status: "insufficient_evidence",
        articleCount: 0,
        flaggedClaimCount: 0,
        wikipediaFound: false,
        social,
        markdown: `# Subject Report: ${params.subjectName}\n\nNo articles matched this subject in the current corpus and no Wikipedia article was found. Ingest more sources or broaden the query before regenerating.`,
      };
    }
  }

  const evidence: EvidenceItem[] = articles.map((a) => ({
    article_id: a.id,
    title: a.title,
    source_name: a.source_name,
    published_at: a.published_at,
    url: a.url,
    snippet: truncate(a.content ?? a.description ?? "", SNIPPET_CHARS),
    source_sentiment: a.source_sentiment,
    source_emotion: a.source_emotion,
  }));

  const validIds = new Set(evidence.map((e) => e.article_id));
  const userPrompt = buildUserPrompt({
    subjectName: params.subjectName,
    query: params.query,
    evidence,
    wikipedia,
    social,
  });

  let raw: string;
  try {
    raw = await callOpenRouter(env, {
      systemPrompt: SYSTEM_PROMPT,
      userPrompt,
    });
  } catch (err) {
    const errorMessage = err instanceof Error ? err.message : String(err);
    const reportId = await saveReport(env, {
      subject_name: params.subjectName,
      query: params.query,
      status: "failed",
      model: env.OPENROUTER_MODEL,
      articleIds: [...validIds],
      flaggedClaimCount: 0,
      wikipedia,
      social,
      errorMessage,
    });
    return {
      reportId,
      status: "failed",
      articleCount: articles.length,
      flaggedClaimCount: 0,
      wikipediaFound: wikipedia.found,
      social,
      errorMessage,
    };
  }

  let parsed: StructuredReport;
  try {
    parsed = extractJson(raw) as StructuredReport;
  } catch (err) {
    const errorMessage = `Model output was not valid JSON: ${
      err instanceof Error ? err.message : String(err)
    }`;
    const reportId = await saveReport(env, {
      subject_name: params.subjectName,
      query: params.query,
      status: "failed",
      model: env.OPENROUTER_MODEL,
      articleIds: [...validIds],
      flaggedClaimCount: 0,
      wikipedia,
      social,
      errorMessage,
    });
    return {
      reportId,
      status: "failed",
      articleCount: articles.length,
      flaggedClaimCount: 0,
      wikipediaFound: wikipedia.found,
      social,
      errorMessage,
    };
  }

  const { report: checked, flaggedCount } = runCitationCheck(parsed, validIds);
  const markdown = renderMarkdown(checked, params.subjectName, wikipedia, social);

  const reportId = await saveReport(env, {
    subject_name: params.subjectName,
    query: params.query,
    status: "completed",
    model: env.OPENROUTER_MODEL,
    articleIds: [...validIds],
    report: checked,
    markdown,
    flaggedClaimCount: flaggedCount,
    wikipedia,
    social,
  });

  return {
    reportId,
    status: "completed",
    articleCount: articles.length,
    flaggedClaimCount: flaggedCount,
    wikipediaFound: wikipedia.found,
    markdown,
    report: checked,
    wikipedia,
    social,
  };
}
