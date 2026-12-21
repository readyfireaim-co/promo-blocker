/**
 * Screening a website form before it reaches you (any server or Worker).
 * The visitor sees the same "thanks" either way, so spammers learn nothing.
 */
import { classify, type AiLike } from "promo-blocker";

export async function handleContactForm(form: FormData, env: { AI?: AiLike }) {
  const verdict = await classify(
    { text: String(form.get("message") ?? ""), subject: String(form.get("subject") ?? ""), from: String(form.get("email") ?? "") },
    { ai: env.AI, context: "the contact form of a web design studio" },
  );
  if (verdict.promo) {
    // Keep it somewhere you can review (database, KV, a log) instead of your inbox.
    console.log("held", verdict);
    return new Response("Thanks! We'll be in touch.");
  }
  // ...send it to yourself as usual...
  return new Response("Thanks! We'll be in touch.");
}
