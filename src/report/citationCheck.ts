import type { StructuredReport, ReportClaim, RiskFinding, TimelineEntry } from "../types";

// This is the actual enforcement mechanism, not the system prompt.
// It mechanically checks every claim-bearing item's citations array
// against the real set of article_ids we sent as evidence, and marks
// anything unsupported. Mode is "flag" per your choice — unsourced
// claims are kept but visibly marked, not silently trusted and not
// removed. If you want "hard reject" later, filter these out instead
// of flagging them.
export function runCitationCheck(
  report: StructuredReport,
  validArticleIds: Set<string>
): { report: StructuredReport; flaggedCount: number } {
  let flaggedCount = 0;

  function checkClaim<T extends { citations: string[]; flagged?: boolean }>(
    claim: T
  ): T {
    const hasValidCitation =
      Array.isArray(claim.citations) &&
      claim.citations.length > 0 &&
      claim.citations.some((id) => validArticleIds.has(id));
    if (!hasValidCitation) {
      flaggedCount++;
      return { ...claim, flagged: true };
    }
    return claim;
  }

  const checked: StructuredReport = {
    ...report,
    biography: (report.biography ?? []).map((c) => checkClaim<ReportClaim>(c)),
    career_history: (report.career_history ?? []).map((c) => checkClaim<ReportClaim>(c)),
    sentiment: {
      overall: report.sentiment?.overall ?? "unclear",
      positive_drivers: (report.sentiment?.positive_drivers ?? []).map((c) =>
        checkClaim<ReportClaim>(c)
      ),
      negative_drivers: (report.sentiment?.negative_drivers ?? []).map((c) =>
        checkClaim<ReportClaim>(c)
      ),
    },
    risk_findings: (report.risk_findings ?? []).map((c) => checkClaim<RiskFinding>(c)),
    timeline: (report.timeline ?? []).map((c) => checkClaim<TimelineEntry>(c)),
  };

  return { report: checked, flaggedCount };
}

export function renderMarkdown(
  report: StructuredReport,
  subjectName: string,
  wikipedia?: import("../types").WikipediaContext,
  social?: import("../types").SocialSearchResult
): string {
  const flag = (f?: boolean) => (f ? " ⚠️ UNSOURCED — no valid citation, verify manually" : "");
  const claimLines = (items: ReportClaim[]) =>
    items.length
      ? items
          .map((c) => `- ${c.text} [${c.citations.join(", ") || "none"}]${flag(c.flagged)}`)
          .join("\n")
      : "_none found in evidence_";

  const riskLines = report.risk_findings.length
    ? report.risk_findings
        .map(
          (r) =>
            `- **${r.risk_type}** (${r.status}): ${r.summary} [${
              r.citations.join(", ") || "none"
            }]${flag(r.flagged)}`
        )
        .join("\n")
    : "_none found in evidence_";

  const timelineLines = report.timeline.length
    ? report.timeline
        .map(
          (t) => `- ${t.date}: ${t.event} [${t.citations.join(", ") || "none"}]${flag(t.flagged)}`
        )
        .join("\n")
    : "_none found in evidence_";

  const wikiSection =
    wikipedia?.found && wikipedia.extract
      ? `## Background (Wikipedia)
> Source: [${wikipedia.title}](${wikipedia.url}) — ${
          wikipedia.language === "en" ? "English Wikipedia" : "Wikipedia Bahasa Indonesia"
        }${wikipedia.lastModified ? `, last modified ${wikipedia.lastModified.slice(0, 10)}` : ""}
> This section is sourced from Wikipedia, a community-edited encyclopedia. It has a different
> reliability profile from the news evidence below. Treat it as background context only.

${wikipedia.extract}

`
      : "";

  const wikiBackground =
    (report as unknown as { wikipedia_background?: string }).wikipedia_background;
  const wikiBackgroundSection =
    wikiBackground && wikiBackground.trim().length > 0
      ? `## Subject Overview (from Wikipedia context)
${wikiBackground}

`
      : "";

  const foundSocialHits = social?.hits.filter((h) => h.exists) ?? [];
  const socialSection =
    foundSocialHits.length > 0
      ? `## Social Media Presence (unverified)
> Detected via HTTP status-code checks only — not content-verified, not confirmed to belong to this subject. Username collisions across unrelated people are common.

${foundSocialHits.map((h) => `- [${h.site}](${h.url})`).join("\n")}

`
      : "";

  return `# Subject Report: ${subjectName}

## Executive Summary
${report.executive_summary}

${wikiSection}${wikiBackgroundSection}${socialSection}## Biography (news-evidence grounded)
${claimLines(report.biography)}

## Career History (news-evidence grounded)
${claimLines(report.career_history)}

## Sentiment Analysis
Overall: **${report.sentiment.overall}**

Positive drivers:
${claimLines(report.sentiment.positive_drivers)}

Negative drivers:
${claimLines(report.sentiment.negative_drivers)}

## Risk and Red Flag Review
${riskLines}

## Timeline
${timelineLines}

## Contradictions and Data Gaps
${report.contradictions_and_gaps.length ? report.contradictions_and_gaps.map((g) => `- ${g}`).join("\n") : "_none noted_"}

## Confidence Assessment
${report.confidence_assessment}

---
⚠️ Claims marked UNSOURCED were produced by the model without a citation this system could verify against the retrieved evidence set. They are shown, not deleted — treat them as unverified until you check them manually.
`;
}
