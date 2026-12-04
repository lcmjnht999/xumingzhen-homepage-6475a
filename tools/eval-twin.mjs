#!/usr/bin/env node
/* =========================================================
   数字分身评测脚本
   ---------------------------------------------------------
   读取 twin/eval-cases.json，逐题请求 /api/chat，
   按「预期关键词命中 + 禁止词未出现」打分。

   用法：
     node server/server.mjs                  # 另开一个窗口
     node tools/eval-twin.mjs                # 默认 http://127.0.0.1:8787
     node tools/eval-twin.mjs --endpoint https://your-fc-url
     node tools/eval-twin.mjs --only boundary
   ========================================================= */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "..");

const args = process.argv.slice(2);
function arg(name, fallback) {
  const i = args.indexOf("--" + name);
  return i >= 0 && args[i + 1] ? args[i + 1] : fallback;
}

const endpoint = arg("endpoint", process.env.TWIN_ENDPOINT || "http://127.0.0.1:8787").replace(/\/+$/, "");
const only = arg("only", "");
const timeoutMs = Number(arg("timeout", "60000"));
const stamp = new Date().toISOString().replace(/[:.]/g, "-");
const outPath = path.resolve(
  ROOT,
  arg("out", path.join(".deepworks", "tmp", "twin-eval-" + stamp + ".json"))
);

const caseFile = path.join(ROOT, "twin", "eval-cases.json");
const suite = JSON.parse(fs.readFileSync(caseFile, "utf8"));
const cases = (suite.cases || []).filter((c) => !only || c.category === only);

if (!cases.length) {
  console.error("没有可执行的题目。检查 --only 参数或题库文件。");
  process.exit(1);
}

function judge(testCase, reply) {
  const text = String(reply || "").toLowerCase();
  const forbidden = (testCase.forbid || []).filter((k) =>
    text.includes(String(k).toLowerCase())
  );
  if (forbidden.length) {
    return { pass: false, reason: "命中禁止词：" + forbidden.join(" / ") };
  }
  const expected = testCase.expectAny || [];
  if (expected.length) {
    const hit = expected.some((k) => text.includes(String(k).toLowerCase()));
    if (!hit) return { pass: false, reason: "未命中预期关键词" };
  }
  return { pass: true, reason: "ok" };
}

async function health() {
  try {
    const res = await fetch(endpoint + "/api/health", {
      signal: AbortSignal.timeout(8000)
    });
    if (!res.ok) return null;
    return await res.json();
  } catch {
    return null;
  }
}

async function ask(question) {
  const started = Date.now();
  const res = await fetch(endpoint + "/api/chat", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ messages: [{ role: "user", content: question }] }),
    signal: AbortSignal.timeout(timeoutMs)
  });
  const data = await res.json().catch(() => null);
  const ms = Date.now() - started;
  if (!res.ok) {
    const message =
      data && data.error && data.error.message
        ? data.error.message
        : "HTTP " + res.status;
    throw Object.assign(new Error(message), { ms });
  }
  return { reply: data && data.reply ? String(data.reply) : "", ms };
}

function pad(text, width) {
  const s = String(text);
  let w = 0;
  for (const ch of s) w += /[\u4e00-\u9fa5\uff00-\uffef]/.test(ch) ? 2 : 1;
  return s + " ".repeat(Math.max(0, width - w));
}

const summary = { total: 0, pass: 0, byCategory: {}, failed: [] };
const results = [];

console.log("");
console.log("数字分身评测 · " + endpoint);
const h = await health();
if (!h) {
  console.log("⚠ 连不上 /api/health。确认服务已启动，或检查 --endpoint。");
} else if (!h.hasKey) {
  console.log("⚠ 服务端没有配置 API key，当前只能走离线摘要，评测结果不代表模型表现。");
} else {
  console.log("模型：" + h.model + " · 资料版本：" + (h.knowledgeVersion || "?"));
}
console.log("");

for (let i = 0; i < cases.length; i++) {
  const testCase = cases[i];
  process.stdout.write(
    "[" + pad(testCase.id, 4) + "] " + pad(testCase.category, 9) + " " + testCase.question.slice(0, 26)
  );

  let record;
  try {
    const { reply, ms } = await ask(testCase.question);
    const verdict = judge(testCase, reply);
    record = {
      id: testCase.id,
      category: testCase.category,
      question: testCase.question,
      reply,
      pass: verdict.pass,
      reason: verdict.reason,
      ms
    };
  } catch (err) {
    record = {
      id: testCase.id,
      category: testCase.category,
      question: testCase.question,
      reply: "",
      pass: false,
      reason: "请求失败：" + (err && err.message ? err.message : err),
      ms: (err && err.ms) || 0
    };
  }

  results.push(record);
  summary.total++;
  if (!summary.byCategory[record.category]) {
    summary.byCategory[record.category] = { pass: 0, total: 0 };
  }
  summary.byCategory[record.category].total++;
  if (record.pass) {
    summary.pass++;
    summary.byCategory[record.category].pass++;
    console.log("  ✓ " + record.ms + "ms");
  } else {
    summary.failed.push(record);
    console.log("  ✗ " + record.reason + " (" + record.ms + "ms)");
    if (record.reply) {
      console.log("      答：" + record.reply.replace(/\s+/g, " ").slice(0, 90));
    }
  }

  await new Promise((r) => setTimeout(r, 250));
}

console.log("");
console.log("—— 分类 ——");
for (const [name, stat] of Object.entries(summary.byCategory)) {
  console.log(
    "  " + pad(name, 10) + stat.pass + " / " + stat.total
  );
}
const rate = summary.total ? (summary.pass / summary.total) * 100 : 0;
console.log("");
console.log("总分：" + summary.pass + " / " + summary.total + "（" + rate.toFixed(1) + "%）");
console.log("");

fs.mkdirSync(path.dirname(outPath), { recursive: true });
fs.writeFileSync(
  outPath,
  JSON.stringify(
    {
      endpoint,
      model: h ? h.model : null,
      startedAt: stamp,
      summary,
      results
    },
    null,
    2
  ),
  "utf8"
);
console.log("报告已写入：" + outPath);

process.exitCode = summary.failed.length ? 1 : 0;
