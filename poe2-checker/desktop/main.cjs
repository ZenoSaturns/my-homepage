const { app, BrowserWindow, clipboard, globalShortcut, ipcMain, Notification } = require("electron");
const path = require("node:path");

const HOTKEY = "CommandOrControl+Shift+E";
let mainWindow = null;
let watchTimer = null;
let lastClipboard = "";
let checkerPort = 0;

function looksLikeItem(text) {
  return /^(Item Class|物品类别|物品種類):/m.test(text) && /^(Rarity|稀有度):/m.test(text);
}

function stopWatch() {
  if (watchTimer) {
    clearInterval(watchTimer);
    watchTimer = null;
  }
}

function startWatch() {
  stopWatch();
  lastClipboard = clipboard.readText();
  watchTimer = setInterval(() => {
    const text = clipboard.readText();
    if (!text || text === lastClipboard) return;
    lastClipboard = text;
    if (looksLikeItem(text)) deliverClipboard(text, "watch");
  }, 800);
}

async function checkText(text) {
  const response = await fetch(`http://127.0.0.1:${checkerPort}/api/parse`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ text }),
  });
  return response.json();
}

async function deliverClipboard(text, source) {
  if (!mainWindow) return;
  mainWindow.show();
  mainWindow.focus();
  mainWindow.webContents.send("clipboard:item", text);
  try {
    const result = await checkText(text);
    if (Notification.isSupported()) {
      const title = result.alert ? "值得留意" : "没有高价提醒";
      const body = result.alert
        ? result.reasons.map((reason) => reason.title).join("；")
        : result.item?.ok
          ? `${result.item.name} 没有达到提醒门槛`
          : result.item?.error || "剪贴板不是物品文本";
      new Notification({ title, body }).show();
    }
  } catch (error) {
    if (Notification.isSupported()) {
      new Notification({ title: "检查失败", body: error.message }).show();
    }
  }
  if (source === "hotkey") lastClipboard = text;
}

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1180,
    height: 860,
    title: "流放之路2 高价装备检查",
    webPreferences: {
      preload: path.join(__dirname, "preload.cjs"),
      contextIsolation: true,
      nodeIntegration: false,
    },
  });
  mainWindow.loadURL(`http://127.0.0.1:${checkerPort}/`);
  mainWindow.on("closed", () => {
    mainWindow = null;
  });
}

ipcMain.handle("clipboard:read", () => clipboard.readText());
ipcMain.handle("clipboard:watch", (_event, enabled) => {
  if (enabled) startWatch();
  else stopWatch();
  return { watching: Boolean(watchTimer) };
});

app.whenReady().then(async () => {
  const { startServer } = await import("../server.js");
  const started = await startServer(0);
  checkerPort = started.port;
  createWindow();

  const registered = globalShortcut.register(HOTKEY, () => {
    deliverClipboard(clipboard.readText(), "hotkey");
  });
  if (!registered) {
    console.error(`hotkey ${HOTKEY} could not be registered`);
  }
});

app.on("will-quit", () => {
  stopWatch();
  globalShortcut.unregisterAll();
});

app.on("window-all-closed", () => {
  app.quit();
});
