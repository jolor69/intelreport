import type { Env } from "../types";

export async function callOpenRouter(
  env: Env,
  params: {
    systemPrompt: string;
    userPrompt: string;
    maxTokens?: number;
    temperature?: number;
  }
): Promise<string> {
  const res = await fetch("https://openrouter.ai/api/v1/chat/completions", {
    method: "POST",
    headers: {
      "content-type": "application/json",
      authorization: `Bearer ${env.OPENROUTER_API_KEY}`,
      // OpenRouter asks for these for attribution; harmless if ignored.
      "HTTP-Referer": "https://neulab.xyz",
      "X-Title": "Intelligence Research Report Generator",
    },
    body: JSON.stringify({
      model: env.OPENROUTER_MODEL,
      temperature: params.temperature ?? 0.2,
      max_tokens: params.maxTokens ?? 4000,
      messages: [
        { role: "system", content: params.systemPrompt },
        { role: "user", content: params.userPrompt },
      ],
    }),
  });

  if (!res.ok) {
    const body = await res.text().catch(() => "");
    throw new Error(
      `OpenRouter request failed: ${res.status} ${res.statusText} — ${body.slice(0, 500)}`
    );
  }

  const data = (await res.json()) as {
    choices?: { message?: { content?: string } }[];
  };
  const content = data.choices?.[0]?.message?.content;
  if (!content) {
    throw new Error("OpenRouter returned no content in choices[0].message.content");
  }
  return content;
}
