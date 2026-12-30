(() => {
  const ALL_IDOLS = Array.isArray(window.ALL_IDOLS) ? window.ALL_IDOLS : [];

  const BRAND_LABELS = {
    ALL: "全部偶像（6 大企划）",
    "765PRO_ALLSTARS": "765PRO ALLSTARS（本家）",
    CINDERELLA_GIRLS: "灰姑娘女孩（CG）",
    MILLION_LIVE: "百万现场！（ML）",
    SideM: "SideM",
    SHINY_COLORS: "闪耀色彩（SC）",
    GAKUEN_IDOLMASTER: "学园偶像大师（学マス）"
  };

  const LUCK_LEVELS = ["大吉", "中吉", "小吉", "吉", "末吉", "大吉"];
  const LUCK_TIPS = [
    "灵感爆棚，适合开启新计划",
    "保持微笑，好运正在靠近",
    "宜听喜欢的歌放松心情",
    "主动打招呼会有意外收获",
    "稳扎稳打，一步步收获惊喜",
    "尝试新事物会带来好兆头",
    "多喝温水，注意劳逸结合",
    "和朋友聊聊近况心情更好"
  ];
  const LUCKY_COLORS = [
    "星光粉", "苍穹蓝", "向日葵黄", "薄荷绿",
    "薰衣草紫", "香槟金", "珊瑚橙", "珍珠白"
  ];

  const HISTORY_KEY = "imas_fortune_history_v1";
  const NAME_KEY = "imas_fortune_name_v1";

  let currentLang = "both";
  let currentRecord = null;
  let lastBrandKey = "ALL";

  const el = {
    dateBadge: document.getElementById("fortune-date-badge"),
    countdownBadge: document.getElementById("countdown-badge"),
    nameInput: document.getElementById("producer-name"),
    brandGrid: document.getElementById("brand-grid"),
    drawPanel: document.getElementById("draw-panel"),
    revealOverlay: document.getElementById("reveal-overlay"),
    resultPanel: document.getElementById("result-panel"),
    resultModeTag: document.getElementById("result-mode-tag"),
    resultHeadline: document.getElementById("result-headline"),
    luckStamp: document.getElementById("luck-stamp"),
    resultImage: document.getElementById("result-image"),
    resultBrandTag: document.getElementById("result-brand-tag"),
    resultFurigana: document.getElementById("result-furigana"),
    resultNameZh: document.getElementById("result-name-zh"),
    resultNameJa: document.getElementById("result-name-ja"),
    luckyTip: document.getElementById("lucky-tip"),
    luckyNumber: document.getElementById("lucky-number"),
    luckyColor: document.getElementById("lucky-color"),
    resultQuoteZh: document.getElementById("result-quote-zh"),
    resultQuoteJa: document.getElementById("result-quote-ja"),
    profileGrid: document.getElementById("profile-grid"),
    btnBack: document.getElementById("btn-back"),
    btnRandom: document.getElementById("btn-random"),
    btnCopy: document.getElementById("btn-copy"),
    btnOfficial: document.getElementById("btn-official"),
    historyPanel: document.getElementById("history-panel"),
    historyList: document.getElementById("history-list"),
    btnClearHistory: document.getElementById("btn-clear-history"),
    toast: document.getElementById("toast")
  };

  // 按日本时间 04:00（北京时间 03:00）切日
  function getFortuneDate() {
    const jstShiftedMs = Date.now() + 9 * 3600 * 1000 - 4 * 3600 * 1000;
    return new Date(jstShiftedMs).toISOString().slice(0, 10);
  }

  function updateClockBadges() {
    const fortuneDate = getFortuneDate();
    el.dateBadge.textContent = `占卜日：${fortuneDate}`;

    // 下次 UTC 19:00 (= JST 04:00 / CST 03:00)
    const now = new Date();
    const nextReset = new Date(Date.UTC(
      now.getUTCFullYear(),
      now.getUTCMonth(),
      now.getUTCDate(),
      19, 0, 0, 0
    ));
    if (now.getTime() >= nextReset.getTime()) {
      nextReset.setUTCDate(nextReset.getUTCDate() + 1);
    }
    const diffSec = Math.max(0, Math.floor((nextReset.getTime() - now.getTime()) / 1000));
    const h = String(Math.floor(diffSec / 3600)).padStart(2, "0");
    const m = String(Math.floor((diffSec % 3600) / 60)).padStart(2, "0");
    const s = String(diffSec % 60).padStart(2, "0");
    el.countdownBadge.textContent = `距明日 03:00 重置：${h}:${m}:${s}`;
  }

  // 确定性哈希：优先 SHA-256，若在 file:// 非安全上下文禁用 subtle 则使用纯 JS 双 32 位哈希
  async function hashBytes(str) {
    if (window.crypto && window.crypto.subtle && window.TextEncoder) {
      try {
        const buf = await window.crypto.subtle.digest("SHA-256", new TextEncoder().encode(str));
        const view = new DataView(buf);
        return [view.getUint32(0, false), view.getUint32(4, false), view.getUint32(8, false), view.getUint32(12, false)];
      } catch (_) {
        // fall through to JS hash
      }
    }
    let h1 = 0xdeadbeef ^ str.length;
    let h2 = 0x41c6ce57 ^ str.length;
    let h3 = 0x9e3779b9 ^ str.length;
    let h4 = 0x85ebca6b ^ str.length;
    for (let i = 0; i < str.length; i++) {
      const ch = str.charCodeAt(i);
      h1 = Math.imul(h1 ^ ch, 2654435761);
      h2 = Math.imul(h2 ^ ch, 1597334677);
      h3 = Math.imul(h3 ^ ch, 2246822507);
      h4 = Math.imul(h4 ^ ch, 3266489909);
    }
    return [h1 >>> 0, h2 >>> 0, h3 >>> 0, h4 >>> 0];
  }

  function getPool(brandKey) {
    if (brandKey === "ALL") return ALL_IDOLS;
    return ALL_IDOLS.filter((item) => item.brand_folder === brandKey);
  }

  function showToast(msg) {
    el.toast.textContent = msg;
    el.toast.classList.remove("hidden");
    clearTimeout(showToast._timer);
    showToast._timer = setTimeout(() => el.toast.classList.add("hidden"), 2200);
  }

  function getProducerDisplayName(rawName) {
    const clean = (rawName || "").trim();
    return clean ? `${clean}P` : "无名P";
  }

  async function drawFortune(brandKey, isRandom = false) {
    const pool = getPool(brandKey);
    if (!pool.length) {
      showToast("未找到偶像数据，请确认 idols_data.js 是否存在");
      return;
    }

    lastBrandKey = brandKey;
    const rawName = el.nameInput.value.trim().slice(0, 10);
    try {
      localStorage.setItem(NAME_KEY, rawName);
    } catch (_) {}

    const dateStr = getFortuneDate();
    el.revealOverlay.classList.remove("hidden");

    const seed = isRandom
      ? `random|${Date.now()}|${Math.random()}|${brandKey}`
      : `${dateStr}|${brandKey}|${rawName}`;
    const [h1, h2, h3, h4] = await hashBytes(seed);

    const idol = pool[h1 % pool.length];
    const luck = LUCK_LEVELS[h2 % LUCK_LEVELS.length];
    const tip = LUCK_TIPS[h3 % LUCK_TIPS.length];
    const color = LUCKY_COLORS[h4 % LUCKY_COLORS.length];
    const number = (h2 % 99) + 1;

    await new Promise((resolve) => setTimeout(resolve, 680));
    el.revealOverlay.classList.add("hidden");

    currentRecord = {
      idol,
      brandKey,
      producerName: rawName,
      dateStr,
      luck,
      tip,
      color,
      number,
      isRandom
    };

    renderResult(currentRecord);
    saveHistory(currentRecord);
    el.resultPanel.classList.remove("hidden");
    el.resultPanel.scrollIntoView({ behavior: "smooth", block: "start" });
  }

  function renderResult(rec) {
    const { idol, producerName, dateStr, luck, tip, color, number, isRandom, brandKey } = rec;
    const pName = getProducerDisplayName(producerName);
    const displayName = currentLang === "ja" ? idol.name_ja : idol.name_zh;

    el.resultModeTag.textContent = isRandom
      ? `随机加抽 · 卡池：${BRAND_LABELS[brandKey] || brandKey}`
      : `今日确定签 (${dateStr}) · 卡池：${BRAND_LABELS[brandKey] || brandKey}`;

    el.resultHeadline.textContent = `${pName}，今日为你占卜的偶像是「${displayName}」！`;
    el.luckStamp.textContent = luck;

    el.resultImage.src = `idols/${idol.image_path}`;
    el.resultImage.alt = idol.name_zh;
    el.resultBrandTag.textContent = idol.brand_zh;

    el.resultFurigana.textContent = idol.furigana || "";
    el.resultNameZh.textContent = idol.name_zh;
    el.resultNameJa.textContent = idol.name_ja;
    el.resultNameZh.classList.toggle("hidden", currentLang === "ja");
    el.resultNameJa.classList.toggle("hidden", currentLang === "zh");

    el.luckyTip.textContent = tip;
    el.luckyNumber.textContent = String(number);
    el.luckyColor.textContent = color;

    el.resultQuoteZh.textContent = idol.quote_zh;
    el.resultQuoteJa.textContent = idol.quote_ja;
    el.resultQuoteZh.classList.toggle("hidden", currentLang === "ja");
    el.resultQuoteJa.classList.toggle("hidden", currentLang === "zh");

    const fields = [
      ["声优 (CV)", idol.cv_ja || "暂未附声"],
      ["年龄", idol.age || "不明"],
      ["生日", idol.birthday || "不明"],
      ["星座", currentLang === "ja" ? idol.zodiac_ja : idol.zodiac_zh],
      ["血型", idol.blood_type || "不明"],
      ["身高", idol.height || "不明"],
      ["体重", idol.weight || "不明"],
      ["三围", idol.three_sizes || "—"],
      ["出身地", currentLang === "ja" ? idol.hometown_ja : idol.hometown_zh],
      ["兴趣爱好", currentLang === "ja" ? idol.hobby_ja : idol.hobby_zh]
    ];

    el.profileGrid.innerHTML = fields
      .map(
        ([k, v]) =>
          `<div class="profile-item"><span class="k">${escapeHtml(k)}</span><span class="v">${escapeHtml(String(v))}</span></div>`
      )
      .join("");

    el.btnOfficial.href = idol.detail_url || "https://idollist.idolmaster-official.jp/";
  }

  function escapeHtml(str) {
    return str
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function loadHistory() {
    try {
      const raw = localStorage.getItem(HISTORY_KEY);
      const arr = raw ? JSON.parse(raw) : [];
      return Array.isArray(arr) ? arr : [];
    } catch (_) {
      return [];
    }
  }

  function saveHistory(rec) {
    const arr = loadHistory();
    const item = {
      id: rec.idol.id,
      brandKey: rec.brandKey,
      producerName: rec.producerName,
      dateStr: rec.dateStr,
      luck: rec.luck,
      tip: rec.tip,
      color: rec.color,
      number: rec.number,
      isRandom: rec.isRandom,
      ts: Date.now()
    };
    const filtered = arr.filter(
      (x) => !(x.id === item.id && x.dateStr === item.dateStr && x.producerName === item.producerName && x.isRandom === item.isRandom)
    );
    filtered.unshift(item);
    const next = filtered.slice(0, 8);
    try {
      localStorage.setItem(HISTORY_KEY, JSON.stringify(next));
    } catch (_) {}
    renderHistory(next);
  }

  function renderHistory(items = loadHistory()) {
    if (!items.length) {
      el.historyPanel.classList.add("hidden");
      return;
    }
    el.historyPanel.classList.remove("hidden");
    el.historyList.innerHTML = items
      .map((item, idx) => {
        const idol = ALL_IDOLS.find((x) => x.id === item.id);
        if (!idol) return "";
        const tag = item.isRandom ? "随机" : item.dateStr;
        return `
          <div class="history-item" data-idx="${idx}">
            <img src="idols/${idol.image_path}" alt="${escapeHtml(idol.name_zh)}" />
            <div class="history-meta">
              <div class="h-name">${escapeHtml(idol.name_zh)} · ${escapeHtml(item.luck)}</div>
              <div class="h-sub">${escapeHtml(getProducerDisplayName(item.producerName))} · ${escapeHtml(tag)}</div>
            </div>
          </div>`;
      })
      .join("");

    el.historyList.querySelectorAll(".history-item").forEach((node) => {
      node.addEventListener("click", () => {
        const idx = Number(node.dataset.idx);
        const h = items[idx];
        const idol = ALL_IDOLS.find((x) => x.id === h.id);
        if (!idol) return;
        currentRecord = { ...h, idol };
        renderResult(currentRecord);
        el.resultPanel.classList.remove("hidden");
        el.resultPanel.scrollIntoView({ behavior: "smooth", block: "start" });
      });
    });
  }

  function initEvents() {
    el.brandGrid.querySelectorAll(".brand-btn").forEach((btn) => {
      btn.addEventListener("click", () => drawFortune(btn.dataset.brand, false));
    });

    document.querySelectorAll(".lang-switch button").forEach((btn) => {
      btn.addEventListener("click", () => {
        currentLang = btn.dataset.lang;
        document.querySelectorAll(".lang-switch button").forEach((b) => b.classList.remove("active"));
        btn.classList.add("active");
        if (currentRecord) renderResult(currentRecord);
      });
    });

    el.btnBack.addEventListener("click", () => {
      el.resultPanel.classList.add("hidden");
      el.drawPanel.scrollIntoView({ behavior: "smooth", block: "start" });
    });

    el.btnRandom.addEventListener("click", () => {
      drawFortune(lastBrandKey, true);
    });

    el.btnCopy.addEventListener("click", async () => {
      if (!currentRecord) return;
      const { idol, dateStr, luck, tip, color, number, producerName, isRandom } = currentRecord;
      const pName = getProducerDisplayName(producerName);
      const text = [
        `【偶像大签 · ${isRandom ? "随机签" : dateStr}】`,
        `${pName} 抽到了「${idol.name_zh}（${idol.name_ja}）」· ${luck}`,
        `企划：${idol.brand_zh}`,
        `运势：${tip} | 幸运色：${color} | 幸运数字：${number}`,
        `寄语：${idol.quote_zh}`
      ].join("\n");
      try {
        await navigator.clipboard.writeText(text);
        showToast("签文已复制到剪贴板！");
      } catch (_) {
        const ta = document.createElement("textarea");
        ta.value = text;
        document.body.appendChild(ta);
        ta.select();
        document.execCommand("copy");
        document.body.removeChild(ta);
        showToast("签文已复制到剪贴板！");
      }
    });

    el.btnClearHistory.addEventListener("click", () => {
      try {
        localStorage.removeItem(HISTORY_KEY);
      } catch (_) {}
      renderHistory([]);
      showToast("已清空抽签记录");
    });

    try {
      const savedName = localStorage.getItem(NAME_KEY);
      if (savedName) el.nameInput.value = savedName;
    } catch (_) {}
  }

  updateClockBadges();
  setInterval(updateClockBadges, 1000);
  initEvents();
  renderHistory();
})();
