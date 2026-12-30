// server/utils/webhook.js
import crypto from "crypto";

const WEBHOOK_TIMEOUT_MS = 5_000;

const getWebhookUrls = () => {
  const raw = process.env.WEBHOOK_URL || "";
  return raw
    .split(",")
    .map((u) => u.trim())
    .filter((u) => /^https?:\/\//i.test(u));
};

/**
 * Dispatch an event-driven outbound HTTP webhook POST to every URL configured
 * in WEBHOOK_URL (comma-separated). If WEBHOOK_SECRET is set, requests include
 * an HMAC-SHA256 signature in the X-MurMur-Signature header.
 *
 * Fire-and-forget: failures are logged and never block message delivery.
 */
export const dispatchWebhook = async (event, data) => {
  const urls = getWebhookUrls();
  if (!urls.length) return;

  const body = JSON.stringify({
    event,
    timestamp: new Date().toISOString(),
    data
  });

  const headers = {
    "Content-Type": "application/json",
    "X-MurMur-Event": event
  };

  const secret = process.env.WEBHOOK_SECRET;
  if (secret) {
    const hmac = crypto.createHmac("sha256", secret).update(body).digest("hex");
    headers["X-MurMur-Signature"] = `sha256=${hmac}`;
  }

  await Promise.allSettled(
    urls.map(async (url) => {
      try {
        const res = await fetch(url, {
          method: "POST",
          headers,
          body,
          signal: AbortSignal.timeout(WEBHOOK_TIMEOUT_MS)
        });
        if (!res.ok) {
          console.warn(`[webhook] ${event} -> ${url} returned HTTP ${res.status}`);
        }
      } catch (err) {
        console.warn(`[webhook] ${event} -> ${url} failed: ${err.message}`);
      }
    })
  );
};
