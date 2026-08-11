-- Migration 004: add social_json to reports
-- Run with:
--   npx wrangler d1 execute intel-report-db --file migration_004_social.sql --remote
--
-- Safe to run multiple times — ALTER TABLE ADD COLUMN in D1 will error
-- ("duplicate column") on a second run, which is safe to ignore.

ALTER TABLE reports ADD COLUMN social_json TEXT;
