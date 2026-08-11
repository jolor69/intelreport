export interface Env {
  DB: D1Database;
  APIFY_API_TOKEN: string;
  OPENROUTER_API_KEY: string;
  ADMIN_KEY: string;
  REPORT_KEY: string;
  OPENROUTER_MODEL: string;
}

export interface Article {
  id: string;
  source_provider: string;
  external_article_id: string | null;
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
  author: string | null;
  dedupe_hash: string;
  title_fingerprint: string;
  source_emotion: string | null;
  source_sentiment: string | null;
  created_at: string;
  updated_at: string;
}

export interface EvidenceItem {
  article_id: string;
  title: string;
  source_name: string | null;
  published_at: string | null;
  url: string;
  snippet: string;
  source_sentiment: string | null;
  source_emotion: string | null;
}

export interface ReportClaim {
  text: string;
  citations: string[];
  flagged?: boolean;
}

export interface RiskFinding {
  risk_type: string;
  status:
    | "confirmed_conviction"
    | "formal_charge"
    | "investigation"
    | "allegation"
    | "denial"
    | "acquittal"
    | "no_sufficient_evidence";
  summary: string;
  citations: string[];
  flagged?: boolean;
}

export interface TimelineEntry {
  date: string;
  event: string;
  citations: string[];
  flagged?: boolean;
}

export interface StructuredReport {
  executive_summary: string;
  wikipedia_background?: string;
  social_presence_summary?: string;
  biography: ReportClaim[];
  career_history: ReportClaim[];
  sentiment: {
    overall: "positive" | "negative" | "neutral" | "mixed" | "unclear";
    positive_drivers: ReportClaim[];
    negative_drivers: ReportClaim[];
  };
  risk_findings: RiskFinding[];
  timeline: TimelineEntry[];
  contradictions_and_gaps: string[];
  confidence_assessment: string;
}

export interface WikipediaContext {
  found: boolean;
  language: "en" | "id" | null;
  title: string | null;
  extract: string | null;
  url: string | null;
  lastModified: string | null;
}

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
