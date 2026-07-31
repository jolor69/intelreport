-- Migration 001: add wikipedia_json to reports
-- Run with:
--   npx wrangler d1 execute intel-report-db --file migration_001_wikipedia.sql --remote
--
-- Safe to run multiple times — IF NOT EXISTS on the column check is not
-- supported in SQLite, but ALTER TABLE ADD COLUMN is idempotent in D1
-- if the column doesn't already exist. If you run this twice you'll get
-- a "duplicate column" error which you can safely ignore.

ALTER TABLE reports ADD COLUMN wikipedia_json TEXT;
