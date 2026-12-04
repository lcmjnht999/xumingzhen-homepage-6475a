/* 数字分身 · 健康检查（Vercel） */
export default function handler(req, res) {
  const apiKey = (process.env.OPENAI_API_KEY || "").trim();
  const model = (process.env.OPENAI_MODEL || "deepseek-chat").trim();
  res.statusCode = 200;
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  res.setHeader("Cache-Control", "no-store");
  res.end(
    JSON.stringify({
      ok: true,
      hasKey: Boolean(apiKey),
      model: model,
      at: new Date().toISOString()
    })
  );
}
