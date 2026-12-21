/**
 * The smallest useful deployment: an Email Worker that screens one address.
 *
 * Setup (5 minutes):
 *   1. Cloudflare dashboard → your domain → Email → Email Routing: turn it on, and add your
 *      real inbox (and optionally a quarantine address) under Destination addresses.
 *   2. `npx wrangler deploy` this folder.
 *   3. Email Routing → Routing rules: hello@yourdomain.com → Send to a Worker → promo-blocker.
 *
 * Genuine mail reaches FORWARD_TO. Self-promotion goes to QUARANTINE_TO (if set) with an
 * X-Promo-Blocker header, so a Gmail filter can label it; otherwise it's dropped and logged.
 */
import { createEmailHandler, type AiLike } from "promo-blocker";

interface Env {
  AI: AiLike; // Workers AI binding from wrangler.jsonc
  FORWARD_TO: string;
  QUARANTINE_TO?: string;
  ALLOW?: string; // comma-separated senders or domains that always get through
}

export default {
  email: createEmailHandler<Env>({
    forwardTo: (env) => env.FORWARD_TO,
    quarantineTo: (env) => env.QUARANTINE_TO || undefined,
    ai: (env) => env.AI,
    allow: (from, env) => (env.ALLOW ?? "").split(",").some((a) => a.trim() && from.toLowerCase().endsWith(a.trim().toLowerCase())),
    classify: { context: "the contact inbox of a small business" },
    onBlocked: (m) => console.log("held self-promotion", { from: m.from, subject: m.subject, reason: m.verdict.reason }),
    onError: (e) => console.error("promo-blocker error, delivered unchecked", e),
  }),
};
