import { describe, expect, it } from "vitest";
import { classify, scoreRules, type AiLike } from "../src/index.js";

const PITCH = `Hi there, I came across your website and noticed a few issues with your SEO.
We are a leading digital marketing agency and we offer link building, guest posts and
high DA backlinks that will get you to the first page of Google. Book a quick call?
Reply STOP to unsubscribe.`;

const SOFT_PITCH = `Hello! Loved your site. Our team builds Shopify stores for brands like yours —
would you be open to a short call this week to see if we could help?`;

const CUSTOMER = `Hi, I run a small bakery and I need someone to set up an AI agent that answers
WhatsApp orders and adds them to our Google Sheet. Budget around $800. Can you help?`;

const CUSTOMER_SEO = `Our website traffic dropped after we moved to Shopify. Can someone look at our SEO and fix the redirects?`;

describe("rules", () => {
  it("scores an obvious pitch high", () => {
    const r = scoreRules(PITCH);
    expect(r.score).toBeGreaterThanOrEqual(7);
    expect(r.signals).toContain("backlinks");
  });
  it("leaves a genuine request near zero", () => {
    expect(scoreRules(CUSTOMER).score).toBeLessThan(2);
    expect(scoreRules(CUSTOMER_SEO).score).toBeLessThan(2);
  });
});

describe("classify without AI", () => {
  it("blocks blatant spam", async () => {
    const v = await classify({ text: PITCH });
    expect(v).toMatchObject({ promo: true, by: "rules" });
  });
  it("lets customers through", async () => {
    expect((await classify({ text: CUSTOMER })).promo).toBe(false);
    expect((await classify({ text: CUSTOMER_SEO })).promo).toBe(false);
  });
});

describe("classify with AI", () => {
  const fakeAI = (reply: unknown): AiLike & { calls: number } => ({
    calls: 0,
    async run() {
      this.calls++;
      return reply;
    },
  });

  it("uses the model for borderline messages", async () => {
    const ai = fakeAI({ response: '{"promo": true, "confidence": 0.9, "reason": "Agency offering store builds"}' });
    const v = await classify({ text: SOFT_PITCH }, { ai });
    expect(ai.calls).toBe(1);
    expect(v).toMatchObject({ promo: true, by: "ai", reason: "Agency offering store builds" });
  });
  it("skips the model for blatant spam", async () => {
    const ai = fakeAI({ response: '{"promo": false}' });
    const v = await classify({ text: PITCH }, { ai });
    expect(ai.calls).toBe(0);
    expect(v.promo).toBe(true);
  });
  it("falls back to rules when the model fails", async () => {
    const ai: AiLike = { run: async () => { throw new Error("boom"); } };
    const v = await classify({ text: CUSTOMER }, { ai });
    expect(v).toMatchObject({ promo: false, by: "rules" });
  });
  it("falls back to rules when the reply isn't JSON", async () => {
    const v = await classify({ text: CUSTOMER }, { ai: fakeAI({ response: "I think it's fine" }) });
    expect(v.by).toBe("rules");
  });
});

describe("model fallback", () => {
  it("tries the next model when one is retired", async () => {
    const seen: string[] = [];
    const ai: AiLike = {
      async run(model) {
        seen.push(model);
        if (seen.length === 1) throw new Error("5028: model was deprecated");
        return { response: '{"promo": true, "confidence": 0.8, "reason": "Studio pitching its services"}' };
      },
    };
    const v = await classify({ text: SOFT_PITCH }, { ai, model: ["old-model", "new-model"] });
    expect(seen).toEqual(["old-model", "new-model"]);
    expect(v).toMatchObject({ promo: true, by: "ai" });
  });
});
