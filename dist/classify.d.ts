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
import { type Rule } from "./rules.js";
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
export declare const DEFAULT_MODELS: string[];
/** @deprecated use DEFAULT_MODELS */
export declare const DEFAULT_MODEL: string;
/** Decides whether a message is self-promotion. Never throws. */
export declare function classify(input: ClassifyInput, opts?: ClassifyOptions): Promise<Verdict>;
