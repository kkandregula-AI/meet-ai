// MeetOS — Vercel serverless proxy for OpenAI Whisper (speech → English).
// The browser records audio and POSTs it here as multipart/form-data with the
// moderator's OpenAI key in the x-openai-key header (BYOK). This proxy forwards
// it to OpenAI's /audio/translations endpoint, which returns English text from
// any source language. Keeps CORS clean and the key out of the page's origin.
//
// Needs Node 18+ (global fetch/FormData/Blob — default on Vercel).
// Disable Vercel's body parser so we get the raw multipart stream.

export const config = { api: { bodyParser: false } };

function readRaw(req) {
  return new Promise((resolve, reject) => {
    const parts = [];
    req.on("data", (c) => parts.push(c));
    req.on("end", () => resolve(Buffer.concat(parts)));
    req.on("error", reject);
  });
}

export default async function handler(req, res) {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", "POST, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type, x-openai-key");
  if (req.method === "OPTIONS") return res.status(200).end();
  if (req.method !== "POST") return res.status(405).json({ error: "POST only" });

  const key = req.headers["x-openai-key"] || process.env.OPENAI_API_KEY;
  if (!key) return res.status(403).json({ error: "No OpenAI key (send x-openai-key or set OPENAI_API_KEY)" });

  try {
    const raw = await readRaw(req);                    // the browser's multipart body
    const contentType = req.headers["content-type"] || "";
    if (contentType.indexOf("multipart/form-data") === -1) {
      return res.status(400).json({ error: "Expected multipart/form-data audio upload" });
    }
    // Forward the exact multipart body straight to OpenAI, reusing the boundary.
    const upstream = await fetch("https://api.openai.com/v1/audio/translations", {
      method: "POST",
      headers: { "Authorization": "Bearer " + key, "Content-Type": contentType },
      body: raw,
    });
    const text = await upstream.text();
    res.status(upstream.status);
    res.setHeader("Content-Type", upstream.headers.get("content-type") || "application/json");
    return res.send(text);
  } catch (err) {
    return res.status(502).json({ error: "Whisper upstream error: " + err.message });
  }
}
