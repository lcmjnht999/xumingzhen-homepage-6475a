/* 自动生成：node tools/build-netlify.mjs */
export default async () =>
  new Response(
    JSON.stringify({
      ok: true,
      mode: (process.env.OPENAI_API_KEY || "").trim() ? "model" : "no-key",
      model: (process.env.OPENAI_MODEL || "deepseek-chat").trim()
    }),
    { headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" } }
  );
