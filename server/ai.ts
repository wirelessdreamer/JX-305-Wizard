import OpenAI from "openai";
import type { AiPatchRecommendation, AiSearchResponse, Patch } from "../shared/types.js";

export async function searchPatchesWithAi(query: string, patches: Patch[]): Promise<AiSearchResponse> {
  const apiKey = process.env.OPENAI_API_KEY;
  if (!apiKey) {
    return localSearch(query, patches);
  }

  const openai = new OpenAI({ apiKey });
  const candidates = patches.slice(0, 80).map((patch) => ({
    id: patch.id,
    name: patch.name,
    bank: patch.bankLabel,
    slot: patch.slot,
    category: patch.category,
    tags: patch.tags
  }));

  const response = await openai.responses.create({
    model: process.env.OPENAI_MODEL ?? "gpt-5",
    input: [
      {
        role: "system",
        content:
          "You recommend Roland JX-305 patches. Return only patches from the provided candidate list. Prefer concrete sonic matches and safe temporary edits."
      },
      {
        role: "user",
        content: JSON.stringify({ query, candidates })
      }
    ],
    text: {
      format: {
        type: "json_schema",
        name: "jx305_patch_recommendations",
        strict: true,
        schema: {
          type: "object",
          additionalProperties: false,
          required: ["recommendations"],
          properties: {
            recommendations: {
              type: "array",
              maxItems: 6,
              items: {
                type: "object",
                additionalProperties: false,
                required: ["patchId", "score", "reason", "suggestedTweaks"],
                properties: {
                  patchId: { type: "string" },
                  score: { type: "number", minimum: 0, maximum: 1 },
                  reason: { type: "string" },
                  suggestedTweaks: {
                    type: "array",
                    items: { type: "string" }
                  }
                }
              }
            }
          }
        }
      }
    }
  });

  const parsed = JSON.parse(response.output_text) as { recommendations: AiPatchRecommendation[] };
  return { query, recommendations: parsed.recommendations, mode: "openai" };
}

export function localSearch(query: string, patches: Patch[]): AiSearchResponse {
  const words = query
    .toLowerCase()
    .split(/[^a-z0-9+']+/)
    .filter(Boolean);

  const recommendations = patches
    .map((patch) => {
      const haystack = [patch.name, patch.category, patch.bankLabel, ...patch.tags].join(" ").toLowerCase();
      const matches = words.filter((word) => haystack.includes(word));
      const styleBoost = scoreStyleWords(query, patch);
      const score = Math.min(1, matches.length / Math.max(1, words.length) + styleBoost);
      return {
        patchId: patch.id,
        score,
        reason:
          score > 0
            ? `Matched ${[patch.name, patch.category, ...patch.tags.slice(0, 3)].join(", ")}.`
            : `Closest available ${patch.category.toLowerCase()} candidate.`,
        suggestedTweaks: suggestedTweaks(query)
      };
    })
    .filter((item) => item.score > 0.05)
    .sort((a, b) => b.score - a.score)
    .slice(0, 6);

  return { query, recommendations, mode: "local" };
}

function scoreStyleWords(query: string, patch: Patch): number {
  const text = query.toLowerCase();
  const tags = new Set(patch.tags);
  let score = 0;
  if (/acid|303|squelch/.test(text) && tags.has("acid")) score += 0.45;
  if (/bass|low|sub/.test(text) && tags.has("low-end")) score += 0.3;
  if (/bright|cut|sharp/.test(text) && /lead|acid|brass/i.test(patch.category)) score += 0.2;
  if (/dark|warm|wide|pad|atmos/.test(text) && tags.has("wide")) score += 0.25;
  if (/vocal|voice|talk|robot/.test(text) && tags.has("vocal")) score += 0.35;
  if (/drum|808|909|kick|snare/.test(text) && patch.category === "Rhythm") score += 0.4;
  return score;
}

function suggestedTweaks(query: string): string[] {
  const text = query.toLowerCase();
  const tweaks: string[] = [];
  if (/brighter|bright|cut/.test(text)) tweaks.push("Raise cutoff frequency temporarily.");
  if (/darker|warm/.test(text)) tweaks.push("Lower cutoff and soften resonance.");
  if (/acid|squelch/.test(text)) tweaks.push("Increase resonance and add envelope depth.");
  if (/wider|motion|moving/.test(text)) tweaks.push("Add LFO filter depth or chorus-style multi-effect.");
  if (/punch|short|pluck/.test(text)) tweaks.push("Shorten amp release and tighten filter decay.");
  return tweaks.length ? tweaks : ["Audition the patch, then compare a temporary cutoff/resonance variation."];
}
