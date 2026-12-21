import { describe, expect, it } from "vitest";
import { createEmailHandler, type IncomingEmail } from "../src/index.js";

function fakeEmail(from: string, subject: string, body: string) {
  const raw = `From: ${from}\r\nTo: hello@example.com\r\nSubject: ${subject}\r\nContent-Type: text/plain\r\n\r\n${body}`;
  const forwarded: { to: string; tag: string | null }[] = [];
  const msg: IncomingEmail = {
    from,
    to: "hello@example.com",
    raw: new Response(raw).body!,
    headers: new Headers({ subject }),
    async forward(to, headers) {
      forwarded.push({ to, tag: headers?.get("X-Promo-Blocker") ?? null });
    },
  };
  return { msg, forwarded };
}

describe("createEmailHandler", () => {
  const blocked: string[] = [];
  const handler = createEmailHandler({
    forwardTo: "me@inbox.test",
    quarantineTo: "me+promo@inbox.test",
    onBlocked: (m) => void blocked.push(m.subject),
  });

  it("forwards a genuine email", async () => {
    const { msg, forwarded } = fakeEmail("client@shop.test", "Need help", "Can you build us a WhatsApp ordering bot? Budget $800.");
    await handler(msg, {});
    expect(forwarded).toEqual([{ to: "me@inbox.test", tag: "passed; rules" }]);
  });

  it("holds a pitch back and sends it to quarantine", async () => {
    const { msg, forwarded } = fakeEmail(
      "seo@agency.test",
      "Quick question",
      "We are a digital marketing agency. We offer guest posts and backlinks to rank on the first page. Reply STOP to unsubscribe.",
    );
    await handler(msg, {});
    expect(forwarded[0].to).toBe("me+promo@inbox.test");
    expect(forwarded[0].tag).toMatch(/^blocked/);
    expect(blocked).toContain("Quick question");
  });

  it("always lets allowlisted senders through", async () => {
    const { msg, forwarded } = fakeEmail("receipts@stripe.com", "Your receipt", "Special offer 50% off backlinks guest posts");
    await handler(msg, {});
    expect(forwarded).toEqual([{ to: "me@inbox.test", tag: "allowed" }]);
  });
});
