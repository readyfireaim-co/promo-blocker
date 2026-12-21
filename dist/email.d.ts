/**
 * createEmailHandler(): a ready-made Cloudflare Email Worker handler.
 *
 * Point an Email Routing rule (e.g. hello@yourdomain.com → "Send to a Worker") at a Worker
 * that exports this as its `email` handler. For every message it:
 *
 *   1. lets trusted senders straight through (your allowlist, plus your own domain),
 *   2. reads the message and asks classify() whether it is self-promotion,
 *   3. forwards genuine mail to your inbox, and holds self-promotion back:
 *      either forwarding it to a quarantine address, handing it to your onBlocked callback
 *      (to save in a database, say), or both. Nothing is bounced, because bounces confirm
 *      to spammers that your address is live.
 *
 * If anything goes wrong it forwards the message anyway (fail-open), so a bug never loses
 * a real customer's email.
 */
import { type AiLike, type ClassifyOptions, type Verdict } from "./classify.js";
/** The parts of Cloudflare's ForwardableEmailMessage this handler uses. */
export interface IncomingEmail {
    readonly from: string;
    readonly to: string;
    readonly raw: ReadableStream<Uint8Array>;
    readonly headers: Headers;
    forward(rcptTo: string, headers?: Headers): Promise<unknown>;
}
export interface BlockedEmail {
    from: string;
    to: string;
    subject: string;
    text: string;
    verdict: Verdict;
    receivedAt: string;
}
export interface EmailHandlerOptions<Env> {
    /** Your real inbox. Must be a verified destination address in Email Routing. */
    forwardTo: string | ((env: Env) => string);
    /** e.g. (env) => env.AI. Without it, rules decide alone. */
    ai?: (env: Env) => AiLike | undefined;
    /** Optional verified address that receives held messages, tagged so you can filter them. */
    quarantineTo?: string | ((env: Env) => string | undefined);
    /** Called for each held message. Save it, log it, notify yourself. Errors here are swallowed. */
    onBlocked?: (msg: BlockedEmail, env: Env) => Promise<void> | void;
    /**
     * Trusted senders that skip the check: full addresses ("boss@acme.com") or domains
     * ("stripe.com", which also covers subdomains). Can also be an async function, so you
     * can look senders up in your own customer list.
     */
    allow?: string[] | ((from: string, env: Env) => Promise<boolean> | boolean);
    /** Passed to classify(); `context` matters most. */
    classify?: Omit<ClassifyOptions, "ai">;
    /** Called when the handler hit an error and forwarded the message unchecked. */
    onError?: (err: unknown, env: Env) => void;
}
/** Senders that are almost never self-promotion and that you don't want to lose. */
export declare const DEFAULT_ALLOW: string[];
export declare function createEmailHandler<Env = unknown>(opts: EmailHandlerOptions<Env>): (message: IncomingEmail, env: Env) => Promise<void>;
