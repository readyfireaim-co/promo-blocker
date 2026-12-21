/**
 * promo-blocker
 *
 * Keeps self-promotion (agency pitches, SEO and backlink offers, cold outreach, lead lists)
 * out of your inbox and out of your website's forms.
 *
 *   classify()            Is this message self-promotion? Use it on contact forms, comments,
 *                         marketplace posts, support tickets: anything people send you.
 *   createEmailHandler()  A drop-in Cloudflare Email Worker that screens your inbox.
 *   scoreRules() / RULES  The offline rules, if you want to tune or extend them.
 *
 * Made by Ready, Fire, Aim! (https://readyfireaim.co). MIT licensed.
 */

export { classify, DEFAULT_MODEL, DEFAULT_MODELS } from "./classify.js";
export type { AiLike, ClassifyInput, ClassifyOptions, Verdict } from "./classify.js";
export { createEmailHandler, DEFAULT_ALLOW } from "./email.js";
export type { BlockedEmail, EmailHandlerOptions, IncomingEmail } from "./email.js";
export { RULES, RULES_CERTAIN_THRESHOLD, RULES_ONLY_THRESHOLD, scoreRules } from "./rules.js";
export type { Rule, RuleScore } from "./rules.js";
