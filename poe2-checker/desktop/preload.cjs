const { contextBridge, ipcRenderer } = require("electron");

contextBridge.exposeInMainWorld("poe2Desktop", {
  readClipboard: () => ipcRenderer.invoke("clipboard:read"),
  setClipboardWatch: (enabled) => ipcRenderer.invoke("clipboard:watch", Boolean(enabled)),
  onClipboardItem: (handler) => {
    ipcRenderer.on("clipboard:item", (_event, text) => handler(text));
  },
});
