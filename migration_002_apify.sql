ALTER TABLE articles ADD COLUMN title_fingerprint TEXT;
CREATE INDEX IF NOT EXISTS idx_articles_title_fingerprint ON articles (title_fingerprint);
UPDATE articles SET title_fingerprint = lower(title) WHERE title_fingerprint IS NULL;
