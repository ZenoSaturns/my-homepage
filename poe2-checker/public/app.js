const leagueSelect = document.getElementById("league");
const ratesEl = document.getElementById("rates");
const statusEl = document.getElementById("status");
const uniqueRows = document.getElementById("unique-rows");
const affixRows = document.getElementById("affix-rows");
const bargainBtn = document.getElementById("bargain-btn");
const bargainResult = document.getElementById("bargain-result");
const pasteEl = document.getElementById("paste");
const parseBtn = document.getElementById("parse-btn");
const alertBox = document.getElementById("alert-box");

let currentLeague = "";

function divine(value) {
  if (!Number.isFinite(value)) return "—";
  return value >= 10 ? value.toFixed(1) : value.toFixed(2);
}

function setStatus(text) {
  statusEl.textContent = text || "";
}

async function loadMeta(league) {
  setStatus("正在读取价格…");
  const query = league ? `?league=${encodeURIComponent(league)}` : "";
  const response = await fetch(`/api/meta${query}`);
  const data = await response.json();
  if (!response.ok) throw new Error(data.error || "读取失败");
  currentLeague = data.league;
  if (!leagueSelect.options.length) {
    for (const row of data.leagues) {
      const option = document.createElement("option");
      option.value = row.id;
      option.textContent = row.name;
      leagueSelect.appendChild(option);
    }
  }
  leagueSelect.value = currentLeague;
  const rates = data.rates || {};
  ratesEl.textContent = rates.exaltedPerDivine
    ? `1 神圣石 ≈ ${Number(rates.exaltedPerDivine).toFixed(1)} 崇高石` +
      (rates.chaosPerDivine ? `，≈ ${Number(rates.chaosPerDivine).toFixed(1)} 混沌石` : "") +
      `（${rates.source}）`
    : "汇率暂时不可用";

  const uniques = data.prices?.highValue || [];
  uniqueRows.innerHTML = uniques.length
    ? uniques
        .map(
          (row) => `<tr>
            <td>${escapeHtml(row.name)}</td>
            <td>${escapeHtml(row.baseType || "")}</td>
            <td>${divine(row.divine)}</td>
            <td>${row.scoutDivine == null ? "—" : divine(row.scoutDivine)}</td>
            <td>${row.listingCount ?? "—"}</td>
          </tr>`,
        )
        .join("")
    : `<tr><td colspan="5">这个赛季暂时没有达到 1 神圣石的暗金价格。</td></tr>`;

  affixRows.innerHTML = (data.affixes || [])
    .map(
      (row) => `<tr>
        <td>${escapeHtml(row.slot)}</td>
        <td>${escapeHtml(row.label)}<br><span>${escapeHtml(row.text)}</span></td>
        <td>${row.min}</td>
        <td>${escapeHtml(row.statId)}</td>
      </tr>`,
    )
    .join("");

  const tradeNote = data.trade?.available === false ? ` ${data.trade.lastError || ""}` : "";
  setStatus(`已加载 ${data.prices?.highValueCount || 0} 件高价暗金。价格时间 ${data.prices?.fetchedAtIso || ""}。${tradeNote}`);
}

function escapeHtml(value) {
  return String(value)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;");
}

leagueSelect.addEventListener("change", () => {
  loadMeta(leagueSelect.value).catch((error) => setStatus(error.message));
});

bargainBtn.addEventListener("click", async () => {
  bargainBtn.disabled = true;
  bargainResult.textContent = "正在限速搜索交易站…";
  try {
    const response = await fetch("/api/bargains", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ league: currentLeague }),
    });
    const data = await response.json();
    if (!data.ok) {
      const reason = String(data.error || "交易搜索失败").replace(/。+$/, "");
      bargainResult.textContent =
        `低价检查没有完成：${reason}。` +
        (data.status === 403 ? "当前环境的国际服交易搜索返回 403，所以这次低价挂单没有核实。" : "") +
        (data.results?.length ? `\n已完成 ${data.results.length} 组搜索。` : "");
      return;
    }
    const lines = data.results.map((group) => {
      const hits = group.bargains.length
        ? group.bargains.map((row) => `  - ${row.name || group.label}: ${divine(row.divine)} 神圣石（标价 ${row.raw}）`).join("\n")
        : "  - 没有发现明显低于参考价的挂单";
      return `${group.label}，参考 ${divine(group.referenceDivine)} 神圣石，查看 ${group.checked} 条\n${hits}\n  ${group.tradeUrl}`;
    });
    bargainResult.textContent = lines.join("\n\n") || "没有返回结果。";
  } catch (error) {
    bargainResult.textContent = error.message;
  } finally {
    bargainBtn.disabled = false;
  }
});

async function checkPaste() {
  const text = pasteEl.value.trim();
  alertBox.hidden = false;
  if (!text) {
    alertBox.className = "panel quiet";
    alertBox.textContent = "请先粘贴物品文本。";
    return;
  }
  const response = await fetch("/api/parse", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ league: currentLeague, text }),
  });
  const data = await response.json();
  if (!data.item?.ok) {
    alertBox.className = "panel quiet";
    alertBox.textContent = data.item?.error || "无法识别这件物品。";
    return;
  }
  if (!data.alert) {
    alertBox.className = "panel quiet";
    alertBox.innerHTML = `<strong>没有提醒</strong><p>${escapeHtml(data.item.name)} 没有达到高价暗金或高价值词缀的门槛。</p>`;
    return;
  }
  alertBox.className = "panel alert";
  alertBox.innerHTML =
    `<strong>值得留意</strong>` +
    data.reasons
      .map((reason, index) => {
        const search = data.searches[index];
        return `<div class="reason"><strong>${escapeHtml(reason.title)}</strong><div>${escapeHtml(reason.detail)}</div>` +
          `<div><a href="${escapeHtml(search.tradeSite)}" target="_blank" rel="noreferrer">打开交易站</a></div>` +
          `<pre>${escapeHtml(JSON.stringify(search.query, null, 2))}</pre></div>`;
      })
      .join("");
}

parseBtn.addEventListener("click", () => {
  checkPaste().catch((error) => {
    alertBox.hidden = false;
    alertBox.textContent = error.message;
  });
});

pasteEl.addEventListener("paste", () => {
  setTimeout(() => {
    if (pasteEl.value.trim()) checkPaste().catch((error) => setStatus(error.message));
  }, 0);
});

loadMeta().catch((error) => setStatus(error.message));

const desktopTools = document.getElementById("desktop-tools");
const clipboardBtn = document.getElementById("clipboard-btn");
const watchClipboard = document.getElementById("watch-clipboard");
const desktopStatus = document.getElementById("desktop-status");

async function checkClipboardText(text) {
  pasteEl.value = text || "";
  await checkPaste();
  alertBox.scrollIntoView({ behavior: "smooth", block: "center" });
}

if (window.poe2Desktop) {
  desktopTools.hidden = false;
  desktopStatus.textContent = "热键 Ctrl+Shift+E 已就绪。持续监视默认关闭。";
  clipboardBtn.addEventListener("click", async () => {
    const text = await window.poe2Desktop.readClipboard();
    await checkClipboardText(text);
  });
  watchClipboard.addEventListener("change", async () => {
    await window.poe2Desktop.setClipboardWatch(watchClipboard.checked);
    desktopStatus.textContent = watchClipboard.checked
      ? "已打开持续检查。只有剪贴板内容变化时才会检查。"
      : "持续检查已关闭。只有热键或按钮会读取剪贴板。";
  });
  window.poe2Desktop.onClipboardItem((text) => {
    checkClipboardText(text).catch((error) => setStatus(error.message));
  });
}
