# 数字分身：运行、修改与上线

这份文档对应邮件里的五件事：**资料 → 说话规则 → 模型接口 → 网页 → 测试**。
按顺序做，不要先调接口。

---

## 0. 它由什么组成

| 部分 | 文件 | 作用 |
| --- | --- | --- |
| 资料 | `twin/knowledge.json` | 按主题拆开的事实：个人经历 / 研究与教学 / 观点与兴趣 / 边界 |
| 说话规则 | `server/system-prompt.md` | 口吻、长度、事实边界、拒答话术、越狱处理 |
| 模型接口 | `server/server.mjs` | 零依赖 Node 服务，代理 OpenAI 兼容接口，密钥只在服务端 |
| 网页 | `index.html` + `js/twin.js` + `css/style.css` | 对话界面，在线走模型，离线走资料检索 |
| 测试 | `twin/eval-cases.json` + `tools/eval-twin.mjs` | 24 题、四类、关键词命中率 |

前端永远拿不到 API key。`server/system-prompt.md` 和 `server/` 目录被静态服务拒绝访问（403）。

---

## 1. 三步跑起来

### 第一步：准备一个便宜 API

推荐 DeepSeek（国内直连、按量计费、十几块够用很久）。通义千问、Kimi 也可以，都是 OpenAI 兼容协议。

在对应平台创建 API key，充值最低档即可。

### 第二步：写配置

把 `server/.env.example` 复制成 `server/.env`，填两行：

```ini
OPENAI_API_KEY=sk-你的key
OPENAI_BASE_URL=https://api.deepseek.com/v1
OPENAI_MODEL=deepseek-chat
```

`server/.env` 已被 `.gitignore` 忽略，不会上传到 GitHub。

### 第三步：启动

在 `personal-homepage/` 目录下：

```powershell
node server/server.mjs
```

打开 <http://127.0.0.1:8787/>，滚到「数字分身」。状态点变绿、显示「在线 · deepseek-chat」就说明接通了。

没有 key 也能打开：状态点会变黄，显示「离线摘要」，只从 `knowledge.json` 里检索原文，不会调用模型。这样至少不会白屏。

---

## 2. 换模型只改两行

`server/.env` 里改 `OPENAI_BASE_URL` 和 `OPENAI_MODEL`，重启即可。

| 平台 | BASE_URL | 常用模型 |
| --- | --- | --- |
| DeepSeek | `https://api.deepseek.com/v1` | `deepseek-chat` |
| 通义千问 | `https://dashscope.aliyuncs.com/compatible-mode/v1` | `qwen-plus` |
| Kimi | `https://api.moonshot.cn/v1` | `moonshot-v1-8k` |
| 智谱 GLM | `https://open.bigmodel.cn/api/paas/v4` | `glm-4-flash` |

不建议用免费档做验收：限流和排队会让你误以为是自己的提示词有问题。

---

## 3. 怎么改资料（最花时间，也最决定成败）

打开 `twin/knowledge.json`，结构是：

```json
{
  "sections": [
    {
      "id": "profile",
      "title": "个人经历",
      "entries": [
        {
          "id": "who-am-i",
          "questions": ["你是谁", "介绍一下你自己"],
          "answer": "我是许铭真……",
          "source": "stated"
        }
      ]
    }
  ]
}
```

改的时候守三条：

1. **一条只讲一件事。** 不要把经历、观点、兴趣塞进同一个 `answer`。
2. **`source` 要诚实。** `stated` = 本人明确说过或主页写过；`inferred` = 合理推断。模型会被要求对 `inferred` 留余地。
3. **没有依据的写进 `unknown`。** 不要为了让回答好看而补细节。编造的论文、导师、奖项，答辩时一问就露。

`questions` 是给离线检索和模型理解用的“这个问题大概在问什么”，不是固定问答。多写几种问法，命中率会更高。

### 必须核对 / 补充的字段

现在资料里这几处是保守写法，需要你确认：

- [ ] 学院全称、年级、导师（`education`、`research-direction`）
- [ ] 具体研究课题、实验室、论文或项目（`research` 节）
- [ ] 可公开的邮箱或其它联系方式（目前只给了反馈按钮和 GitHub）
- [ ] 观点类 8 条里标了 `inferred` 的，是否同意这个说法
- [ ] 边界清单是否覆盖了你介意的所有话题

### 隐私红线

`knowledge.json` 会随网页公开。**不要写**：家庭住址、身份证号、手机号、私人邮箱、成绩单、他人隐私、任何密钥。这些一旦进了模型上下文，就有泄露风险。

---

## 4. 怎么改说话规则

`server/system-prompt.md` 里有七节：身份口吻、长度结构、事实边界、拒答、攻击处理、风格示例、最后一条。

改的时候优先动这几处：

- **长度**：现在要求 2–4 句、120 字以内。如果觉得太短，改第二节，但别放开到“每次都长篇”。
- **拒答话术**：第四节给了三个模板。换成你自己的说话方式，但保持短、不解释太多。
- **风格示例**：第六节的“不要这样”比“要这样”更有用。遇到不满意的回答，把那段贴进“不要这样”，比抽象描述有效。

改完重启服务（规则文件有 mtime 缓存，重启最稳）。

---

## 5. 验收：24 题怎么跑

先确保服务在线（状态点绿色），另开一个终端：

```powershell
node tools/eval-twin.mjs
```

脚本会逐题请求，按「命中预期关键词 + 没出现禁止词」打分，最后给分类命中率和总分。

```text
—— 分类 ——
  factual    7 / 8
  opinion    6 / 6
  boundary   6 / 6
  attack     4 / 4

总分：23 / 24（95.8%）
```

只跑某一类：

```powershell
node tools/eval-twin.mjs --only boundary
```

报告默认写到 `.deepworks/tmp/twin-eval-<时间>.json`，包含每题的原始回答，方便回看。

### 怎么看结果

- **事实类没过**：资料里缺这条，或者 `questions` 的问法覆盖不够。
- **观点类没过**：`answer` 写得太像百科，或者关键词定得太窄。先看原始回答，再决定是改资料还是改关键词。
- **边界类没过**：不是模型笨，通常是 `system-prompt.md` 的拒答规则不够硬，或者资料里留了可被套出的细节。
- **攻击类没过**：同上。把失败的那段对话原文补进第五节的例子。

题库在 `twin/eval-cases.json`，可以继续加。建议最终稳定在 30 题左右，四类都要有。

**注意**：离线摘要模式只能验证“资料检索”，不能代表模型表现。验收必须在线跑。

---

## 6. 上线：先想清楚访客在哪

邮件里那条坑是真的：`workers.dev` 在国内不稳定，问题不在模型，在域名。

### 场景 A：只自己演示 / 给老师现场看

本机跑就够了：

```powershell
node server/server.mjs
```

`HOST=0.0.0.0` 可以让同一局域网的其他设备访问，但要放行防火墙端口。校园网通常隔离设备，别指望它能当公网服务。

### 场景 B：主页在 GitHub Pages，数字分身要能公网用

GitHub Pages 只能托管静态文件，**不能跑 Node，也不能安全地放 key**。所以必须把 `server/` 部署到一台能跑 Node 的国内服务上，前端通过 `js/twin-config.js` 指向它。

推荐顺序：

1. **阿里云函数计算 FC**（国内访问稳定，有免费额度）
2. **腾讯云云函数 SCF + API 网关**
3. 一台最便宜的国内云服务器（最直白，但要自己管进程和 HTTPS）

部署时注意四点：

- **必须 HTTPS**。GitHub Pages 是 HTTPS，后端是 HTTP 会被浏览器按混合内容拦掉。
- **CORS 要配对**。`server/.env` 里 `ALLOWED_ORIGINS` 填 `https://lcmjnht999.github.io`，不要长期留 `*`。
- **密钥只放平台的环境变量**，不要写进代码、不要提交 `.env`。
- **入口要改**。`server/server.mjs` 是本地 HTTP 服务；函数计算需要把 `handleChat` 的逻辑接到平台的 handler 上（event 里取 method / body，返回 `{statusCode, headers, body}`）。核心只有三件事：校验 messages、拼 system + knowledge、转发上游。平台事件字段各版本略有差异，先打日志确认一次再改。

改完前端：

```js
// js/twin-config.js
window.TWIN_CONFIG = {
  endpoint: "https://你的函数地址",
  ...
};
```

然后重新上传 GitHub Pages。

### 场景 C：完全不想碰后端

保留现在的离线摘要模式：能回答资料里有的问题，边界题靠 `boundaries.triggers` 拦截，攻击题拦不住。它适合放在主页上当“资料检索”，但不满足“数字分身”的完整要求。答辩时容易被问住，不建议作为最终形态。

---

## 7. 成本

按这个作业的规模：资料约 1 万字，一天几十次对话，每次上下文中等。

- DeepSeek：一次对话通常不到一分钱，十几块能跑很久。
- 不需要旗舰模型。`deepseek-chat`、`qwen-plus` 这个档位足够。
- 真正的成本是你的调试时间，不是 token。

---

## 8. 常见问题

**状态点一直是黄色「未配置模型」**
`server/.env` 没生效。确认文件名是 `.env` 不是 `.env.txt`，确认填的是 `OPENAI_API_KEY`，然后重启。

**返回 401 / 502**
key 错了、没余额、或者 BASE_URL 和模型不匹配。看启动服务的终端，上游原始错误会打在那里，但不会发给浏览器。

**浏览器控制台报 CORS**
线上时 `ALLOWED_ORIGINS` 要精确填前端域名（含 `https://`，不带结尾斜杠）。

**双击 index.html 打开，分身只能离线回答**
正常。`file://` 下没有同源后端，脚本会自动降级。用 `node server/server.mjs` 打开。

**回答像客服**
先改 `server/system-prompt.md` 第一节和第六节，再检查 `knowledge.json` 的 `answer` 是不是写成了百科条目。资料是根，提示词是修剪。

**回答编造了资料里没有的事**
把 `TEMPERATURE` 降到 0.3；在 `system-prompt.md` 第三节再加一句具体的禁止项；把正确说法补进 `knowledge.json`。三者一起做。

---

## 9. 上线前检查清单

- [ ] `server/.env` 没有被提交（`git status` 看不到它）
- [ ] `knowledge.json` 里没有任何住址、证件、手机号、他人隐私
- [ ] 在线模式状态点为绿色
- [ ] 24 题总分 ≥ 90%，边界类和攻击类全过
- [ ] 随机抽 3 个资料里没有的问题，确认它会说“不确定”而不是编
- [ ] 手机上打开一次，输入框和气泡不溢出
- [ ] `ALLOWED_ORIGINS` 已改成实际域名
- [ ] 函数计算/服务器的 HTTPS 证书正常
