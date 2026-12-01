// Versão personalizada: exportar e importar trechos (snippets) em arquivo.
//
// Formato do arquivo (JSON, UTF-8):
//   { "formato": "ditado-analys-trechos", "versao": 1,
//     "trechos": [ { "trigger": "...", "replacement": "..." } ] }
// Na importação também se aceita uma lista simples [{ trigger, replacement }].

const FILE_FORMAT = "ditado-analys-trechos";
const MAX_TRIGGER_LENGTH = 100; // mesmo limite que database.js aplica
const MAX_FILE_BYTES = 5 * 1024 * 1024;

function serializeSnippets(snippets) {
  const trechos = (Array.isArray(snippets) ? snippets : [])
    .filter((s) => s && typeof s.trigger === "string" && typeof s.replacement === "string")
    .map((s) => ({ trigger: s.trigger, replacement: s.replacement }));
  return JSON.stringify({ formato: FILE_FORMAT, versao: 1, trechos }, null, 2) + "\n";
}

function parseSnippetsFile(text) {
  let data;
  try {
    data = JSON.parse(String(text).replace(/^﻿/, ""));
  } catch {
    return { snippets: [], skipped: 0, error: "O arquivo não é um arquivo de trechos válido." };
  }
  const list = Array.isArray(data) ? data : Array.isArray(data?.trechos) ? data.trechos : null;
  if (!list) {
    return { snippets: [], skipped: 0, error: "O arquivo não é um arquivo de trechos válido." };
  }
  const seen = new Map();
  let skipped = 0;
  for (const item of list) {
    const trigger = typeof item?.trigger === "string" ? item.trigger.trim() : "";
    const replacement = typeof item?.replacement === "string" ? item.replacement.trim() : "";
    if (!trigger || !replacement || trigger.length > MAX_TRIGGER_LENGTH) {
      skipped++;
      continue;
    }
    // Gatilho repetido no arquivo: fica o último.
    seen.set(trigger.toLowerCase(), { trigger, replacement });
  }
  return { snippets: [...seen.values()], skipped, error: null };
}

function registerSnippetsFileIpc(ipcMain) {
  const fs = require("fs");
  const { dialog, BrowserWindow } = require("electron");

  ipcMain.handle("snippets-export-file", async (event, snippets) => {
    try {
      const win = BrowserWindow.fromWebContents(event.sender) || undefined;
      const result = await dialog.showSaveDialog(win, {
        defaultPath: "trechos-ditado-analys.json",
        filters: [{ name: "Trechos", extensions: ["json"] }],
      });
      if (result.canceled || !result.filePath) return { success: false, canceled: true };
      fs.writeFileSync(result.filePath, serializeSnippets(snippets), "utf-8");
      return { success: true };
    } catch (error) {
      return { success: false, error: error.message };
    }
  });

  ipcMain.handle("snippets-import-file", async (event) => {
    try {
      const win = BrowserWindow.fromWebContents(event.sender) || undefined;
      const result = await dialog.showOpenDialog(win, {
        properties: ["openFile"],
        filters: [{ name: "Trechos", extensions: ["json"] }],
      });
      if (result.canceled || !result.filePaths.length) return { canceled: true };
      const stat = fs.statSync(result.filePaths[0]);
      if (stat.size > MAX_FILE_BYTES) {
        return { snippets: [], skipped: 0, error: "O arquivo é grande demais." };
      }
      return parseSnippetsFile(fs.readFileSync(result.filePaths[0], "utf-8"));
    } catch (error) {
      return { snippets: [], skipped: 0, error: "Não foi possível ler o arquivo." };
    }
  });
}

module.exports = {
  FILE_FORMAT,
  serializeSnippets,
  parseSnippetsFile,
  registerSnippetsFileIpc,
};
