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

import PostalMime from "postal-mime";
import { classify, type AiLike, type ClassifyOptions, type Verdict } from "./classify.js";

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
export const DEFAULT_ALLOW = [
  "stripe.com",
  "google.com",
  "accounts.google.com",
  "github.com",
  "cloudflare.com",
  "apple.com",
  "paypal.com",
];

const domainOf = (addr: string) => addr.toLowerCase().split("@").pop()?.replace(/>$/, "") ?? "";

function inList(from: string, list: string[]): boolean {
  const f = from.toLowerCase();
  const d = domainOf(f);
  return list.some((entry) => {
    const e = entry.toLowerCase().trim();
    if (!e) return false;
    if (e.includes("@")) return f === e;
    return d === e || d.endsWith(`.${e}`);
  });
}

const pick = <Env, T>(v: T | ((env: Env) => T), env: Env): T => (typeof v === "function" ? (v as (env: Env) => T)(env) : v);

export function createEmailHandler<Env = unknown>(opts: EmailHandlerOptions<Env>) {
  return async function email(message: IncomingEmail, env: Env): Promise<void> {
    const inbox = pick(opts.forwardTo, env);
    try {
      // 1. Trusted senders: your own domain, the defaults, and your allowlist.
      const ownDomain = domainOf(message.to);
      const allowed =
        domainOf(message.from) === ownDomain ||
        inList(message.from, DEFAULT_ALLOW) ||
        (Array.isArray(opts.allow) ? inList(message.from, opts.allow) : opts.allow ? await opts.allow(message.from, env) : false);
      if (allowed) {
        await message.forward(inbox, new Headers({ "X-Promo-Blocker": "allowed" }));
        return;
      }

      // 2. Read the message. message.raw can only be read once, so buffer it.
      const raw = await new Response(message.raw).arrayBuffer();
      const parsed = await PostalMime.parse(raw);
      const subject = parsed.subject ?? message.headers.get("subject") ?? "";
      const text = (parsed.text || (parsed.html ? parsed.html.replace(/<[^>]+>/g, " ") : "")).replace(/\s+\n/g, "\n").trim();

      // Bulk-mail headers are a strong hint on their own.
      const bulk = !!(message.headers.get("list-unsubscribe") || /bulk|list/i.test(message.headers.get("precedence") ?? ""));

      const verdict = await classify(
        { text: bulk ? `${text}\n\n[This was sent as bulk mail with an unsubscribe link.]` : text, subject, from: parsed.from?.address ?? message.from },
        { ...opts.classify, ai: opts.ai?.(env) },
      );

      // 3a. Genuine: deliver.
      if (!verdict.promo) {
        await message.forward(inbox, new Headers({ "X-Promo-Blocker": `passed; ${verdict.by}` }));
        return;
      }

      // 3b. Self-promotion: hold it back.
      const held: BlockedEmail = { from: message.from, to: message.to, subject, text: text.slice(0, 20000), verdict, receivedAt: new Date().toISOString() };
      if (opts.onBlocked) {
        try {
          await opts.onBlocked(held, env);
        } catch (e) {
          opts.onError?.(e, env);
        }
      }
      const quarantine = opts.quarantineTo ? pick(opts.quarantineTo, env) : undefined;
      if (quarantine) {
        await message.forward(quarantine, new Headers({ "X-Promo-Blocker": `blocked; ${verdict.by}; ${verdict.reason}`.slice(0, 200) }));
      }
    } catch (err) {
      // Never lose mail because of a bug: deliver it unchecked.
      opts.onError?.(err, env);
      await message.forward(inbox, new Headers({ "X-Promo-Blocker": "error-unchecked" }));
    }
  };
}
