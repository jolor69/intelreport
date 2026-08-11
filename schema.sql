-- Vertical slice schema. Kept in sync with migrations 001-004 applied
-- to the live database. If you're setting up fresh, this file alone
-- is sufficient — no need to also run migration_00X files afterward.

CREATE TABLE IF NOT EXISTS articles (
  id TEXT PRIMARY KEY,
  source_provider TEXT NOT NULL,
  external_article_id TEXT,
  source_name TEXT,
  title TEXT NOT NULL,
  description TEXT,
  content TEXT,
  url TEXT NOT NULL,
  image_url TEXT,
  published_at TEXT,
  language TEXT,
  country TEXT,
  category TEXT,
  author TEXT,
  dedupe_hash TEXT NOT NULL,
  title_fingerprint TEXT,
  source_emotion TEXT,
  source_sentiment TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_articles_dedupe_hash ON articles (dedupe_hash);
CREATE INDEX IF NOT EXISTS idx_articles_url ON articles (url);
CREATE INDEX IF NOT EXISTS idx_articles_published_at ON articles (published_at);

-- Cheap full text search support without a separate FTS5 virtual table yet.
-- LIKE queries against title/description/content are the retrieval risk
-- flagged in README — swap this for FTS5 or a vector index before this
-- corpus gets large.
CREATE INDEX IF NOT EXISTS idx_articles_title ON articles (title);
CREATE INDEX IF NOT EXISTS idx_articles_title_fingerprint ON articles (title_fingerprint);

CREATE TABLE IF NOT EXISTS reports (
  id TEXT PRIMARY KEY,
  subject_name TEXT NOT NULL,
  query TEXT,
  status TEXT NOT NULL, -- 'completed' | 'insufficient_evidence' | 'failed'
  model TEXT,
  article_ids_json TEXT, -- JSON array of article ids used as evidence
  report_json TEXT,      -- structured report (sections + citations + flags)
  report_markdown TEXT,  -- rendered human-readable version
  wikipedia_json TEXT,   -- Wikipedia background context, if found
  social_json TEXT,      -- Social media username presence signals, if checked
  flagged_claim_count INTEGER NOT NULL DEFAULT 0,
  error_message TEXT,
  created_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_reports_subject ON reports (subject_name);
CREATE INDEX IF NOT EXISTS idx_reports_created_at ON reports (created_at);
