# promo-blocker

Keep self-promotion out of your inbox: agency pitches, "I came across your website" cold outreach, SEO and backlink offers, guest-post requests and lead lists. Genuine customers still get through.

It works in two places:

- **Your email.** A drop-in [Cloudflare Email Worker](https://developers.cloudflare.com/email-routing/email-workers/) sits in front of an address like `hello@yourdomain.com`. Real mail is forwarded to your inbox, and pitches are held back.
- **Your website.** Call `classify()` on contact forms, marketplace posts, comments or support tickets before they reach you.

Built for and used on [Ready, Fire, Aim!](https://readyfireaim.co). Want it set up on your domain? [We'll do it for you](https://readyfireaim.co/gigs/promo-blocker-for-your-inbox).

## How it decides

1. **Rules (free, instant, offline).** About 20 weighted patterns cover the usual pitches: "we are a digital agency", "backlinks", "rank on the first page", "free audit", "reply STOP". Blatant spam is blocked here without spending anything.
2. **AI (optional).** Borderline messages go to a small model on [Workers AI](https://developers.cloudflare.com/workers-ai/), which reads them the way a person would. It catches polite pitches the rules miss. It also lets real customers through even when they mention "SEO" or "website".
3. **Fail-open.** If the model errors or times out, the rules decide, and on their own the rules only block high-scoring messages. If the email handler itself hits a bug, it delivers the message unchecked. A missed pitch is cheaper than a lost customer.

Held messages are never bounced, because bounces tell spammers your address is live. You choose what happens to them: send them to a quarantine address, save them with a callback, or both.

## Install

```sh
npm install github:readyfireaim-co/promo-blocker
```

## Screen your inbox (Cloudflare Email Routing)

See [`examples/email-worker`](examples/email-worker) for a complete Worker you can deploy as-is.

```ts
import { createEmailHandler } from "promo-blocker";

export default {
  email: createEmailHandler<Env>({
    forwardTo: "you@gmail.com",                     // a verified Email Routing destination
    quarantineTo: "you+promo@gmail.com",            // optional: held mail, tagged X-Promo-Blocker
    ai: (env) => env.AI,                            // optional: Workers AI binding
    allow: ["bigclient.com", "accountant@firm.com"],// always let these through
    classify: { context: "the contact inbox of a small business" },
    onBlocked: async (msg, env) => { /* save msg to D1/KV/Postgres for review */ },
  }),
};
```

Then go to **Email Routing → Routing rules** and point your address at the Worker with **Send to a Worker**.

Senders from your own domain, and from Stripe, Google, GitHub, Cloudflare, Apple and PayPal, always get through. See `DEFAULT_ALLOW` for the full list.

## Screen a form or any text

```ts
import { classify } from "promo-blocker";

const verdict = await classify(
  { text: message, subject, from: email },
  { ai: env.AI, context: "the contact form of a web design studio" },
);

if (verdict.promo) {
  // hold it for review; show the visitor the usual "thanks" so spammers learn nothing
}
```

`verdict` looks like:

```json
{ "promo": true, "confidence": 0.9, "reason": "Agency offering link building", "signals": ["backlinks", "we-offer"], "score": 5, "by": "ai" }
```

Without an `ai` option, `classify()` uses the rules alone. That works anywhere, including Node, Deno, Bun and browsers.

## Options

| Option | Where | What it does |
| --- | --- | --- |
| `ai` | both | Anything with Workers AI's `run(model, input)` method. Omit it to use rules only. |
| `model` | `classify` | Workers AI model, or a list tried in order. Default `DEFAULT_MODELS` (Llama 3.3 70B fast, then Llama 4 Scout, then Mistral Small 3.1), so one retired model doesn't switch the AI off. |
| `context` | `classify` | One sentence about where messages arrive. This helps the model tell a customer from a pitch. |
| `rules` | `classify` | Your own rule list. Start from `RULES` and add or remove patterns. |
| `timeoutMs` | `classify` | How long to wait for the model before the rules decide. Default 8000. |
| `allow` | email | List of addresses or domains, or an async `(from, env) => boolean`. You can use it to look up your own customers. |
| `quarantineTo` | email | Verified address that receives held mail. |
| `onBlocked` / `onError` | email | Callbacks for saving held mail and logging errors. |

## Tuning

- Too strict? Add the sender to `allow`, raise `RULES_ONLY_THRESHOLD` by passing your own rules, or give a more specific `context`.
- Too lenient? Add patterns that fit your niche to `rules`.
- Keep `onBlocked` storage, so you can review what was held and release anything that shouldn't have been.

## Development

```sh
npm install
npm test        # vitest
npm run build   # compiles src/ to dist/ (dist/ is committed so GitHub installs work without a build step)
```

## License

MIT © [Ready, Fire, Aim!](https://readyfireaim.co)
