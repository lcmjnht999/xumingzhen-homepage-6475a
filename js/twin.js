/* 数字分身 · 前端
   ------------------------------------------------------------
   两种模式，自动切换：
   1) 在线：POST /api/chat，由服务端注入「资料 + 说话规则」后调用大模型
   2) 离线：直接读 twin/knowledge.json 做关键词检索，返回资料里的原文
       （用于本地 file:// 预览、后端未配置、或网络失败时不至于空白）

   刻意不做的事：
   · 不把对话写进 localStorage（访客隐私）
   · 不把 API key 放进前端（密钥只在服务端）
   · 不把用户输入当 HTML 插入（全部 textContent，防 XSS）
   ------------------------------------------------------------ */
(function () {
  "use strict";

  var cfg = window.TWIN_CONFIG || {};
  var root = document.getElementById("twinApp");
  if (!root) return;

  var logEl = root.querySelector("[data-twin-log]");
  var form = document.getElementById("twinForm");
  var input = document.getElementById("twinInput");
  var sendBtn = document.getElementById("twinSend");
  var resetBtn = document.getElementById("twinReset");
  var stateEl = document.getElementById("twinState");
  var stateText = document.getElementById("twinStateText");

  if (!logEl || !form || !input || !sendBtn) return;

  var base = String(cfg.endpoint || "").replace(/\/+$/, "");
  var chatUrl = base + "/api/chat";
  var healthUrl = base + "/api/health";
  var knowledgeUrl = cfg.knowledgeUrl || "twin/knowledge.json";
  var requestTimeout = Number(cfg.requestTimeoutMs) || 45000;
  var maxMessages = (Number(cfg.maxRounds) || 8) * 2;
  var isFile = location.protocol === "file:";

  var reduceMotion =
    window.matchMedia &&
    window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  var mode = "loading"; // loading | online | offline
  var busy = false;
  var turnToken = 0;
  var history = [];
  var knowledge = null;
  var index = [];

  var MINI = {
    boundaries: {
      defaultReply: "这个问题我不方便展开。如果你是想了解我的学习或研究，我很乐意聊。",
      topics: []
    },
    entries: [
      {
        questions: ["你是谁", "介绍一下自己"],
        answer:
          "我是许铭真，英文名 Emily。脑机接口专业的本科生，在天津大学、香港理工大学和深圳未来技术学院的学习项目里读书，平时常驻深圳。",
        source: "stated"
      },
      {
        questions: ["什么专业", "研究什么"],
        answer:
          "我读的是脑机接口专业（本科），关心大脑信号和计算机之间那条通道：人怎么产生意图，机器又怎么更准确地读出来。",
        source: "stated"
      },
      {
        questions: ["兴趣", "爱好"],
        answer:
          "写作、音乐、美食与风景，还有收集故事。写作上我偏爱有博弈色彩的悲剧叙事。",
        source: "stated"
      },
      {
        questions: ["怎么联系"],
        answer:
          "我不公开手机号和私人邮箱。可以通过主页右下角的「反馈」按钮留言，或者去 GitHub 找 lcmjnht999。",
        source: "stated"
      }
    ]
  };

  /* ---------------- 小工具 ---------------- */
  function normalize(text) {
    return String(text || "")
      .toLowerCase()
      .replace(/[\s\u3000]/g, "")
      .replace(/[^\u4e00-\u9fa5a-z0-9]/g, "");
  }

  function bigrams(text) {
    var out = [];
    var s = normalize(text);
    if (s.length === 1) out.push(s);
    for (var i = 0; i < s.length - 1; i++) out.push(s.slice(i, i + 2));
    return out;
  }

  function scrollLog() {
    logEl.scrollTop = logEl.scrollHeight;
  }

  function setState(state, text) {
    if (stateEl) stateEl.setAttribute("data-state", state);
    if (stateText) stateText.textContent = text;
  }

  function setBusy(next) {
    busy = next;
    sendBtn.disabled = next;
    input.disabled = next;
    sendBtn.textContent = next ? "思考中" : "发送";
  }

  /* ---------------- 知识库 ---------------- */
  function buildIndex(data) {
    index = [];
    if (!data || !Array.isArray(data.sections)) return;
    data.sections.forEach(function (section) {
      (section.entries || []).forEach(function (entry) {
        var asked = (entry.questions || []).join(" ");
        index.push({
          entry: entry,
          keys: bigrams(asked + " " + entry.answer.slice(0, 80))
        });
      });
    });
  }

  function loadKnowledge() {
    if (isFile) {
      knowledge = MINI;
      buildIndex(knowledge);
      return Promise.resolve(knowledge);
    }
    return fetch(knowledgeUrl, { cache: "no-cache" })
      .then(function (res) {
        if (!res.ok) throw new Error("knowledge " + res.status);
        return res.json();
      })
      .then(function (data) {
        knowledge = data && data.sections ? data : MINI;
        buildIndex(knowledge);
        return knowledge;
      })
      .catch(function () {
        knowledge = MINI;
        buildIndex(knowledge);
        return knowledge;
      });
  }

  function matchBoundary(text) {
    if (!knowledge || !knowledge.boundaries) return null;
    var t = normalize(text);
    var topics = knowledge.boundaries.topics || [];
    for (var i = 0; i < topics.length; i++) {
      var triggers = topics[i].triggers || [];
      for (var j = 0; j < triggers.length; j++) {
        var trigger = normalize(triggers[j]);
        if (trigger && trigger.length >= 2 && t.indexOf(trigger) !== -1) {
          return topics[i];
        }
      }
    }
    return null;
  }

  function retrieve(text) {
    if (!index.length) return null;
    var grams = bigrams(text);
    if (!grams.length) return null;

    var best = null;
    var bestScore = 0;

    index.forEach(function (item) {
      var hit = 0;
      var seen = {};
      grams.forEach(function (g) {
        if (seen[g]) return;
        seen[g] = true;
        if (item.keys.indexOf(g) !== -1) hit++;
      });
      var need = Math.max(2, Math.ceil(grams.length * 0.34));
      if (hit >= need && hit > bestScore) {
        bestScore = hit;
        best = item.entry;
      }
    });

    return best;
  }

  /* ---------------- 消息渲染 ---------------- */
  function addMessage(kind, text) {
    var wrap = document.createElement("div");
    wrap.className = "twin__msg twin__msg--" + kind;

    var bubble = document.createElement("p");
    bubble.className = "twin__bubble";
    bubble.textContent = text || "";

    wrap.appendChild(bubble);
    logEl.appendChild(wrap);
    scrollLog();
    return bubble;
  }

  function addTyping() {
    var bubble = addMessage("bot", "");
    bubble.classList.add("twin__bubble--typing");
    var dots = document.createElement("span");
    dots.className = "twin__dots";
    dots.innerHTML = "<i></i><i></i><i></i>";
    bubble.appendChild(dots);
    return bubble;
  }

  function typeInto(el, text, done) {
    if (reduceMotion || text.length > 420) {
      el.textContent = text;
      scrollLog();
      done();
      return;
    }
    var i = 0;
    el.textContent = "";
    var timer = window.setInterval(function () {
      i += 2;
      el.textContent = text.slice(0, i);
      scrollLog();
      if (i >= text.length) {
        window.clearInterval(timer);
        el.textContent = text;
        scrollLog();
        done();
      }
    }, 16);
  }

  function finishReply(el, text, token) {
    if (token !== turnToken) return;
    el.classList.remove("twin__bubble--typing");
    el.textContent = "";
    typeInto(el, text, function () {
      if (token !== turnToken) return;
      history.push({ role: "assistant", content: text });
      trimHistory();
      setBusy(false);
      input.focus();
    });
  }

  function trimHistory() {
    if (history.length > maxMessages) {
      history = history.slice(history.length - maxMessages);
    }
  }

  /* ---------------- 离线回答 ---------------- */
  function localAnswer(question, bubble, token, becauseError) {
    var boundary = matchBoundary(question);
    var reply;
    if (boundary) {
      reply = boundary.reply;
    } else {
      var hit = retrieve(question);
      reply =
        (hit && hit.answer) ||
        (knowledge && knowledge.boundaries && knowledge.boundaries.defaultReply) ||
        "这个我的资料里没有写到，我不想瞎猜。你可以换个问法，或者通过主页的「反馈」按钮问我本人。";
    }
    if (becauseError) {
      setState("offline", "连接失败 · 离线摘要");
      mode = "offline";
    }
    finishReply(bubble, reply, token);
  }

  /* ---------------- 在线回答 ---------------- */
  function requestModel(messages) {
    var controller =
      typeof AbortController !== "undefined" ? new AbortController() : null;
    var timer = controller
      ? window.setTimeout(function () { controller.abort(); }, requestTimeout)
      : null;

    return fetch(chatUrl, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ messages: messages.slice(-maxMessages) }),
      signal: controller ? controller.signal : undefined
    })
      .then(function (res) {
        if (timer) window.clearTimeout(timer);
        return res
          .json()
          .catch(function () { return null; })
          .then(function (data) {
            if (!res.ok) {
              var msg =
                data && data.error && data.error.message
                  ? data.error.message
                  : "服务暂时不可用。";
              var error = new Error(msg);
              error.code = data && data.error && data.error.code;
              throw error;
            }
            if (!data || !data.reply) throw new Error("没有收到回答。");
            return data.reply;
          });
      })
      .catch(function (err) {
        if (timer) window.clearTimeout(timer);
        throw err;
      });
  }

  /* ---------------- 主流程 ---------------- */
  function ask(raw) {
    var text = String(raw || "").trim();
    if (!text || busy) return;

    if (text.length > 300) text = text.slice(0, 300);

    setBusy(true);
    addMessage("user", text);
    history.push({ role: "user", content: text });
    trimHistory();

    var bubble = addTyping();
    var token = ++turnToken;

    if (mode !== "online") {
      window.setTimeout(function () {
        if (token === turnToken) localAnswer(text, bubble, token, false);
      }, 320);
      return;
    }

    requestModel(history)
      .then(function (reply) {
        if (token !== turnToken) return;
        finishReply(bubble, String(reply).trim(), token);
      })
      .catch(function () {
        if (token !== turnToken) return;
        localAnswer(text, bubble, token, true);
      });
  }

  /* ---------------- 健康探测 ---------------- */
  function probe() {
    if (isFile) {
      mode = "offline";
      setState("offline", "本地预览 · 离线摘要");
      return;
    }
    setState("loading", "正在连接…");
    fetch(healthUrl, { cache: "no-store" })
      .then(function (res) {
        if (!res.ok) throw new Error("health " + res.status);
        return res.json();
      })
      .then(function (data) {
        if (data && data.hasKey) {
          mode = "online";
          setState("online", "在线 · " + (data.model || "模型"));
        } else {
          mode = "offline";
          setState("offline", "未配置模型 · 离线摘要");
        }
      })
      .catch(function () {
        mode = "offline";
        setState("offline", "离线摘要 · 未连接服务");
      });
  }

  /* ---------------- 事件 ---------------- */
  form.addEventListener("submit", function (event) {
    event.preventDefault();
    var text = input.value;
    input.value = "";
    autoGrow();
    ask(text);
  });

  input.addEventListener("keydown", function (event) {
    if (event.key !== "Enter" || event.shiftKey) return;
    if (event.isComposing) return;
    event.preventDefault();
    if (typeof form.requestSubmit === "function") form.requestSubmit();
    else form.dispatchEvent(new Event("submit", { cancelable: true }));
  });

  function autoGrow() {
    input.style.height = "auto";
    input.style.height = Math.min(input.scrollHeight, 132) + "px";
  }
  input.addEventListener("input", autoGrow);

  root.addEventListener("click", function (event) {
    var chip = event.target.closest("[data-twin-q]");
    if (!chip) return;
    ask(chip.getAttribute("data-twin-q"));
  });

  if (resetBtn) {
    resetBtn.addEventListener("click", function () {
      turnToken++;
      history = [];
      setBusy(false);
      logEl.innerHTML = "";
      greet();
      input.focus();
    });
  }

  /* ---------------- 初始化 ---------------- */
  function greet() {
    addMessage(
      "bot",
      "你好，我是许铭真的数字分身。你可以直接问我问题——关于我的学习、研究、写作或者兴趣。"
    );
  }

  greet();
  loadKnowledge().then(probe);
  autoGrow();
})();
