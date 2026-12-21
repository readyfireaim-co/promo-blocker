/**
 * Fast, free, offline rules that spot self-promotion.
 *
 * Each rule adds a weight to a score when its pattern matches. The rules are tuned for the
 * messages that clog a small business inbox: agencies pitching services, SEO and backlink
 * offers, "I found your website" cold outreach, guest-post requests and so on.
 *
 * Rules alone are deliberately cautious (see RULES_ONLY_THRESHOLD): a genuine customer can
 * use words like "website" or "SEO" when asking for help. When an AI binding is available,
 * classify() uses these scores as one signal and lets the model make the call.
 */

export interface Rule {
  /** Short stable id, shown in the verdict so you can see why a message was blocked. */
  id: string;
  /** Matched case-insensitively against the subject and body. */
  pattern: RegExp;
  /** How strongly this points to self-promotion. 1 = weak hint, 3 = near-certain. */
  weight: number;
}

export const RULES: Rule[] = [
  // The sender is selling their own services.
  { id: "we-offer", pattern: /\b(we|i) (offer|provide|specialize in|specialise in)\b/i, weight: 2 },
  { id: "our-services", pattern: /\bour (services|agency|team of (experts|developers|designers)|portfolio|pricing|packages?)\b/i, weight: 2 },
  { id: "agency-intro", pattern: /\b(we are|we're|i am|i'm) an? (leading |top |award[- ]winning |full[- ]service )?(digital|marketing|seo|web|software|development|design|growth|lead generation|outsourcing) (agency|company|firm|studio|expert|consultant)\b/i, weight: 3 },
  { id: "hire-us", pattern: /\b(hire us|work with us|partner with us|let us help you|let me help you grow)\b/i, weight: 2 },

  // Classic cold-outreach openers.
  { id: "found-your-site", pattern: /\b(i|we) (came across|found|was (browsing|checking out|looking at)|noticed) your (website|site|business|company|profile|store)\b/i, weight: 2 },
  { id: "noticed-issues", pattern: /\b(your (website|site) (is|has) (not|missing|several|a few) |noticed (some|a few|several) (issues|errors|problems) (on|with) your)/i, weight: 2 },
  { id: "quick-question-pitch", pattern: /\b(would you be (interested|open) (in|to)|are you (interested|open) (in|to))\b.{0,60}\b(services?|offer|proposal|partnership|collaboration|demo|call)\b/i, weight: 2 },
  { id: "book-a-call", pattern: /\b(book|schedule|hop on|jump on) a (quick |free |short |15[- ]minute |30[- ]minute )?(call|demo|meeting|chat)\b/i, weight: 1 },

  // SEO / link spam.
  { id: "backlinks", pattern: /\b(backlinks?|link[- ]building|guest posts?|sponsored posts?|do[- ]?follow links?|domain authority|\bDA\b ?\d{2})\b/i, weight: 3 },
  { id: "rank-first-page", pattern: /\b(rank|ranking|get you) (on|to) (the )?(first|1st|top) (page|position)\b/i, weight: 3 },
  { id: "boost-traffic", pattern: /\b(boost|increase|double|triple|skyrocket) (your )?(traffic|sales|revenue|leads|conversions|followers|rankings?)\b/i, weight: 2 },

  // Discounts, offers and urgency.
  { id: "special-offer", pattern: /\b(special|exclusive|limited[- ]time) (offer|discount|deal|price)\b|\b\d{1,2}% off\b/i, weight: 2 },
  { id: "free-audit", pattern: /\bfree (audit|consultation|trial|quote|website review|seo (check|report))\b/i, weight: 2 },

  // Lead lists, crypto and other usual suspects.
  { id: "lead-lists", pattern: /\b(email lists?|b2b (leads|data|database)|verified (contacts|emails)|lead generation services)\b/i, weight: 3 },
  { id: "crypto-pitch", pattern: /\b(crypto|token presale|airdrop|forex signals|investment opportunity)\b/i, weight: 2 },
  { id: "outsourcing", pattern: /\b(offshore|outsourc(e|ing)|dedicated (developers|team)|white[- ]label) (services?|team|developers|partner)?\b/i, weight: 2 },

  // Marketing-email furniture.
  { id: "unsubscribe", pattern: /\b(unsubscribe|opt[- ]out|reply (with )?["'“]?(stop|no|remove)["'”]?)\b/i, weight: 2 },
  { id: "check-out-my", pattern: /\b(check out|visit|see) (my|our) (website|site|channel|portfolio|store|product|app)\b/i, weight: 2 },
];

/** With no AI available, a message is blocked only at or above this score. */
export const RULES_ONLY_THRESHOLD = 4;

/** At or above this score a message is blocked without spending an AI call. */
export const RULES_CERTAIN_THRESHOLD = 7;

export interface RuleScore {
  score: number;
  /** Ids of the rules that matched. */
  signals: string[];
}

/** Scores a message against the rules. Pure and synchronous, so it is cheap to call anywhere. */
export function scoreRules(text: string, rules: Rule[] = RULES): RuleScore {
  let score = 0;
  const signals: string[] = [];
  for (const r of rules) {
    if (r.pattern.test(text)) {
      score += r.weight;
      signals.push(r.id);
    }
  }
  return { score, signals };
}
