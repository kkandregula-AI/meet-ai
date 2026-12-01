// MeetOS — Vercel serverless proxy for the Anthropic API
// Keeps ANTHROPIC_API_KEY server-side. Set it in Vercel → Project → Settings → Environment Variables.

// Prefix allowlist: any current/future Claude model passes, so scaling up or
// swapping a model in index.html's CONFIG.MODELS needs NO proxy change.
// (Tighten to an exact Set here only if you want to pin specific models.)
const MODEL_PREFIX = "claude-";

const MAX_TOKENS_CAP = 4000;     // hard server-side cost ceiling

export default async function handler(req, res) {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", "POST, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type, x-user-key");
  if (req.method === "OPTIONS") return res.status(200).end();
  if (req.method !== "POST") return res.status(405).json({ error: "POST only" });

  const apiKey = req.headers["x-user-key"] || process.env.ANTHROPIC_API_KEY;
  if (!apiKey) return res.status(500).json({ error: "No API key: set ANTHROPIC_API_KEY or send x-user-key (BYOK)" });

  const body = req.body || {};
  if (typeof body.model !== "string" || !body.model.startsWith(MODEL_PREFIX)) {
    // 403 (not 404/400-model) so the client does NOT treat this as "model retired"
    return res.status(403).json({ error: "Model not permitted by proxy: " + body.model });
  }
  body.max_tokens = Math.min(body.max_tokens || 1000, MAX_TOKENS_CAP);

  try {
    const upstream = await fetch("https://api.anthropic.com/v1/messages", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-api-key": apiKey,
        "anthropic-version": "2023-06-01",
      },
      body: JSON.stringify(body),
    });
    const data = await upstream.json();
    return res.status(upstream.status).json(data);
  } catch (err) {
    return res.status(502).json({ error: "Upstream error: " + err.message });
  }
}
