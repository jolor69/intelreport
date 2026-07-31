export async function sha256Hex(input: string): Promise<string> {
  const data = new TextEncoder().encode(input);
  const digest = await crypto.subtle.digest("SHA-256", data);
  return [...new Uint8Array(digest)]
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

export async function computeDedupeHash(params: {
  url?: string | null;
  title: string;
  sourceName?: string | null;
  publishedAt?: string | null;
}): Promise<string> {
  if (params.url && params.url.trim().length > 0) {
    return sha256Hex(`url:${params.url.trim().toLowerCase()}`);
  }
  const fallback = `title:${params.title.trim().toLowerCase()}|source:${(
    params.sourceName ?? ""
  )
    .trim()
    .toLowerCase()}|date:${(params.publishedAt ?? "").trim()}`;
  return sha256Hex(fallback);
}

export function normalizeTitleFingerprint(title: string): string {
  return title
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[^\p{L}\p{N}\s]/gu, "")
    .replace(/\s+/g, " ")
    .trim();
}

export function truncate(text: string | null | undefined, maxChars: number): string {
  if (!text) return "";
  return text.length > maxChars ? text.slice(0, maxChars) + "…" : text;
}

export function nowIso(): string {
  return new Date().toISOString();
}

export function newId(prefix: string): string {
  return `${prefix}_${crypto.randomUUID()}`;
}

export function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body, null, 2), {
    status,
    headers: { "content-type": "application/json; charset=utf-8" },
  });
}
