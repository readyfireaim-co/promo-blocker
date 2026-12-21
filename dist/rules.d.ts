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
export declare const RULES: Rule[];
/** With no AI available, a message is blocked only at or above this score. */
export declare const RULES_ONLY_THRESHOLD = 4;
/** At or above this score a message is blocked without spending an AI call. */
export declare const RULES_CERTAIN_THRESHOLD = 7;
export interface RuleScore {
    score: number;
    /** Ids of the rules that matched. */
    signals: string[];
}
/** Scores a message against the rules. Pure and synchronous, so it is cheap to call anywhere. */
export declare function scoreRules(text: string, rules?: Rule[]): RuleScore;
