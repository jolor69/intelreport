import type { Env, Article } from "../types";
import type { NormalizedArticle } from "../providers/apify";
import { nowIso } from "../util/dedupe";

export interface UpsertResult {
  inserted: number;
  updated: number;
  duplicatesSkipped: number;
  errors: { title: string; error: string }[];
}

export async function upsertArticles(
  env: Env,
  articles: NormalizedArticle[]
): Promise<UpsertResult> {
  const result: UpsertResult = { inserted: 0, updated: 0, duplicatesSkipped: 0, errors: [] };

  for (const a of articles) {
    try {
      const existingByHash = await env.DB.prepare(
        "SELECT id FROM articles WHERE dedupe_hash = ?"
      )
        .bind(a.dedupe_hash)
        .first<{ id: string }>();

      if (existingByHash) {
        await env.DB.prepare(
          `UPDATE articles SET content = ?, image_url = ?, category = ?,
           source_emotion = ?, source_sentiment = ?, updated_at = ?
           WHERE id = ?`
        )
          .bind(
            a.content,
            a.image_url,
            a.category,
            a.source_emotion,
            a.source_sentiment,
            nowIso(),
            existingByHash.id
          )
          .run();
        result.updated++;
        continue;
      }

      const nearDup = await env.DB.prepare(
        `SELECT id FROM articles
         WHERE title_fingerprint = ?
         AND created_at > datetime('now', '-14 days')
         LIMIT 1`
      )
        .bind(a.title_fingerprint)
        .first<{ id: string }>();

      if (nearDup) {
        result.duplicatesSkipped++;
        continue;
      }

      await env.DB.prepare(
        `INSERT INTO articles
         (id, source_provider, external_article_id, source_name, title,
          description, content, url, image_url, published_at, language,
          country, category, author, dedupe_hash, title_fingerprint,
          source_emotion, source_sentiment, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
        .bind(
          a.id,
          a.source_provider,
          a.external_article_id,
          a.source_name,
          a.title,
          a.description,
          a.content,
          a.url,
          a.image_url,
          a.published_at,
          a.language,
          a.country,
          a.category,
          a.author,
          a.dedupe_hash,
          a.title_fingerprint,
          a.source_emotion,
          a.source_sentiment,
          a.created_at,
          a.updated_at
        )
        .run();
      result.inserted++;
    } catch (err) {
      result.errors.push({
        title: a.title,
        error: err instanceof Error ? err.message : String(err),
      });
    }
  }

  return result;
}

export async function searchArticles(
  env: Env,
  query: string,
  limit: number
): Promise<Article[]> {
  const like = `%${query}%`;
  const { results } = await env.DB.prepare(
    `SELECT * FROM articles
     WHERE title LIKE ? OR description LIKE ? OR content LIKE ?
     ORDER BY published_at DESC
     LIMIT ?`
  )
    .bind(like, like, like, limit)
    .all<Article>();
  return results ?? [];
}
