/**
 * classify(): decides whether a message is self-promotion.
 *
 * Two layers:
 *  1. Rules (src/rules.ts): free, instant, offline. Obvious spam is blocked here.
 *  2. An AI model (optional): reads the message the way a person would and catches the
 *     polite, well-written pitches that rules miss, while letting genuine customers through
 *     even when they mention "SEO" or "website".
 *
 * Pass any object with a `run(model, input)` method as `ai`. A Cloudflare Workers AI binding
 * (env.AI) works as-is. Without one, classify() falls back to rules only.
 *
 * Fail-open by design: if the AI call errors or times out, the rules decide, and the rules
 * only block high-scoring messages. Losing a real customer's message costs more than letting
 * one pitch through.
 */

import { RULES, RULES_CERTAIN_THRESHOLD, RULES_ONLY_THRESHOLD, scoreRules, type Rule } from "./rules.js";

/** Anything with Workers AI's run() shape. */
export interface AiLike {
  run(model: string, input: Record<string, unknown>): Promise<unknown>;
}

export interface ClassifyInput {
  /** The message body (plain text is best; strip HTML first). */
  text: string;
  subject?: string;
  /** Sender address or name, given to the model as context only. */
  from?: string;
}

export interface ClassifyOptions {
  /** e.g. env.AI in a Cloudflare Worker. Omit to use rules only. */
  ai?: AiLike;
  /**
   * Workers AI text model(s), tried in order until one answers. Cloudflare retires models from
   * time to time; with a list, one retirement doesn't silently turn the AI layer off.
   */
  model?: string | string[];
  /**
   * One sentence about where the message arrived, so the model knows what "genuine" looks
   * like. e.g. "the contact inbox of a marketplace where clients hire developers".
   */
  context?: string;
  /** Replace or extend the rule list. */
  rules?: Rule[];
  /** Give up on the model after this many milliseconds and let the rules decide. */
  timeoutMs?: number;
}

export interface Verdict {
  /** true = self-promotion; hold it back. */
  promo: boolean;
  /** 0–1, how sure the classifier is. */
  confidence: number;
  /** One short human-readable sentence. */
  reason: string;
  /** Ids of the rules that matched. */
  signals: string[];
  /** Rule score, for logging and tuning. */
  score: number;
  /** What made the decision. */
  by: "rules" | "ai";
}

/** Tried in order. All current Workers AI chat models as of December 2026. */
export const DEFAULT_MODELS = [
  "@cf/meta/llama-3.3-70b-instruct-fp8-fast",
  "@cf/meta/llama-4-scout-17b-16e-instruct",
  "@cf/mistralai/mistral-small-3.1-24b-instruct",
];
/** @deprecated use DEFAULT_MODELS */
export const DEFAULT_MODEL = DEFAULT_MODELS[0];
const MAX_CHARS = 4000;

const SYSTEM = (context: string) =>
  [
    `You screen messages that arrive at ${context}.`,
    "Decide if the message is SELF-PROMOTION: the sender is advertising or selling their own product, service, agency, team, links, SEO, backlinks, guest posts, lead lists, courses, crypto or an 'opportunity', or is cold outreach hoping to sell something.",
    "It is NOT self-promotion when someone genuinely asks for help, asks a question, wants to buy, replies to a conversation, reports a problem, or sends a receipt, invoice or account notice.",
    'Reply with JSON only, no other text: {"promo": true|false, "confidence": 0.0-1.0, "reason": "under 15 words"}',
  ].join("\n");

/** Pulls the first {...} block out of a model reply and reads it. */
function parseModelReply(raw: unknown): { promo: boolean; confidence: number; reason: string } | null {
  const text =
    typeof raw === "string"
      ? raw
      : raw && typeof raw === "object" && "response" in raw
        ? typeof (raw as { response: unknown }).response === "string"
          ? (raw as { response: string }).response
          : JSON.stringify((raw as { response: unknown }).response)
        : "";
  const m = text.match(/\{[\s\S]*?\}/);
  if (!m) return null;
  try {
    const j = JSON.parse(m[0]) as { promo?: unknown; confidence?: unknown; reason?: unknown };
    if (typeof j.promo !== "boolean") return null;
    const c = Number(j.confidence);
    return {
      promo: j.promo,
      confidence: Number.isFinite(c) ? Math.max(0, Math.min(1, c)) : 0.7,
      reason: typeof j.reason === "string" ? j.reason.slice(0, 200) : "",
    };
  } catch {
    return null;
  }
}

function withTimeout<T>(p: Promise<T>, ms: number): Promise<T> {
  return new Promise((resolve, reject) => {
    const t = setTimeout(() => reject(new Error(`timed out after ${ms}ms`)), ms);
    p.then(
      (v) => (clearTimeout(t), resolve(v)),
      (e) => (clearTimeout(t), reject(e)),
    );
  });
}

/** Decides whether a message is self-promotion. Never throws. */
export async function classify(input: ClassifyInput, opts: ClassifyOptions = {}): Promise<Verdict> {
  const body = `${input.subject ? `Subject: ${input.subject}\n\n` : ""}${input.text || ""}`.slice(0, MAX_CHARS);
  const { score, signals } = scoreRules(body, opts.rules ?? RULES);

  const byRules = (why?: string): Verdict => {
    const promo = score >= RULES_ONLY_THRESHOLD;
    return {
      promo,
      confidence: promo ? Math.min(0.95, 0.5 + score / 20) : Math.max(0.5, 0.9 - score / 10),
      reason: why ?? (promo ? `Matched self-promotion patterns: ${signals.join(", ")}` : "No strong self-promotion patterns"),
      signals,
      score,
      by: "rules",
    };
  };

  // Empty messages and blatant spam don't need a model.
  if (!body.trim()) return byRules("Empty message");
  if (score >= RULES_CERTAIN_THRESHOLD || !opts.ai) return byRules();

  const models = Array.isArray(opts.model) ? opts.model : opts.model ? [opts.model] : DEFAULT_MODELS;
  const failures: string[] = [];
  for (const model of models) {
    try {
      const reply = await withTimeout(
        opts.ai.run(model, {
          messages: [
            { role: "system", content: SYSTEM(opts.context ?? "a small business's inbox") },
            { role: "user", content: `${input.from ? `From: ${input.from}\n` : ""}${body}` },
          ],
          max_tokens: 80,
          temperature: 0,
        }),
        opts.timeoutMs ?? 8000,
      );
      const v = parseModelReply(reply);
      if (!v) {
        failures.push(`${model}: unreadable reply`);
        continue;
      }
      return { ...v, reason: v.reason || (v.promo ? "Looks like self-promotion" : "Looks genuine"), signals, score, by: "ai" };
    } catch (e) {
      failures.push(`${model}: ${e instanceof Error ? e.message.slice(0, 120) : "error"}`);
    }
  }
  return byRules(`Model unavailable (${failures.join("; ")}); rules decided`);
}
