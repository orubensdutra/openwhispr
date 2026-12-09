// Versão personalizada: tabelas montadas a partir do ditado.
//
// Ditado:
//   "Tabela. Cabeçalho: marcador, resultado, percentual.
//    Receptor de estrógeno, positivo, 90%. Ki-67, -, 15%. Fim da tabela."
//
// - A tabela vai de "tabela" (começo de frase) até "fim da tabela".
// - "Cabeçalho:" ou "Colunas:" na primeira linha: vira a linha de títulos.
// - Cada linha termina em ponto final, ou com "nova linha" / "próxima linha".
// - As células são separadas por vírgula seguida de espaço (a vírgula de
//   "0,5 cm" não separa nada), ou por "próxima coluna" / "próxima célula".
// - "Vazio" ou "em branco" deixa uma célula vazia; linhas com menos células
//   ficam com as últimas vazias.
// Sem "fim da tabela", o texto fica como está.

function fold(text) {
  return text.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
}

// Mesma posição em `text` e em fold(text): a remoção de acentos de letras
// pré-compostas mantém um caractere por letra depois do normalize NFC.
function foldKeepLength(text) {
  return Array.from(text.normalize("NFC"))
    .map((ch) => {
      const f = fold(ch);
      return f.length === 1 ? f : ch.toLowerCase().length === 1 ? ch.toLowerCase() : ch;
    })
    .join("");
}

const START_RE = /(^|[.!?:;\n]\s*)(tabela)\b\s*[.:,]?\s*/g;
const END_RE = /[\s.,;:]*\bfim\s+da\s+tabela\b[.!]?/;
const ROW_KEYWORD_RE = /[,;.]?\s*\b(?:nova|proxima)\s+linha\b[,.:;]?\s*/g;
const CELL_KEYWORD_RE = /[,;]?\s*\bproxim[ao]\s+(?:coluna|celula)\b[,.:;]?\s*/g;
const HEADER_RE = /^\s*(?:cabecalho|colunas)\s*[:,.]?\s*/;

const CELL_MARK = "\u0001";
const ROW_MARK = "\u0002";

function capitalize(cell) {
  return cell.replace(/^(\s*)(\p{L})/u, (_m, sp, ch) => sp + ch.toLocaleUpperCase("pt-BR"));
}

// Troca as palavras-chave por marcadores, mantendo o texto original nas células.
function markKeywords(body) {
  const folded = foldKeepLength(body);
  const marks = [];
  for (const [re, mark] of [
    [ROW_KEYWORD_RE, ROW_MARK],
    [CELL_KEYWORD_RE, CELL_MARK],
  ]) {
    re.lastIndex = 0;
    let m;
    while ((m = re.exec(folded)) !== null) {
      marks.push({ start: m.index, end: m.index + m[0].length, mark });
    }
  }
  marks.sort((a, b) => a.start - b.start);
  let out = "";
  let cursor = 0;
  const original = body.normalize("NFC");
  for (const m of marks) {
    if (m.start < cursor) continue;
    out += original.slice(cursor, m.start) + m.mark;
    cursor = m.end;
  }
  return out + original.slice(cursor);
}

function parseTableBody(body) {
  const marked = markKeywords(body.trim());
  // Ponto final seguido de espaço (ou no fim) também fecha a linha.
  const rowsText = marked
    .split(new RegExp(`${ROW_MARK}|\\n|\\.(?=\\s|$)`))
    .map((r) => r.trim())
    .filter(Boolean);
  let header = null;
  const rows = [];
  rowsText.forEach((rowText, index) => {
    let text = rowText;
    const isHeader = index === 0 && HEADER_RE.test(foldKeepLength(text));
    if (isHeader) text = text.replace(/^\s*\S+\s*[:,.]?\s*/, "");
    const cells = text
      .split(new RegExp(`${CELL_MARK}|,\\s+|;\\s*`))
      .map((c) => c.trim().replace(/[,;]+$/, ""))
      // "vazio" ou "em branco" deixa a célula vazia.
      .map((c) => (/^(vazio|vazia|em branco)$/.test(fold(c)) ? "" : capitalize(c)))
      .filter((c, i, all) => c !== "" || i < all.length - 1);
    if (!cells.length) return;
    if (isHeader) header = cells;
    else rows.push(cells);
  });
  if (!rows.length && !header) return null;
  const width = Math.max(header ? header.length : 0, ...rows.map((r) => r.length));
  const pad = (r) => [...r, ...Array(width - r.length).fill("")];
  return { header: header ? pad(header) : null, rows: rows.map(pad) };
}

/**
 * Separa o texto em pedaços: { type: "text", text } e { type: "table", header, rows }.
 * Devolve null quando não há tabela completa.
 */
function splitDictatedTables(input) {
  const text = typeof input === "string" ? input.normalize("NFC") : "";
  if (!text) return null;
  const folded = foldKeepLength(text);
  const segments = [];
  let cursor = 0;
  let found = false;
  START_RE.lastIndex = 0;
  let m;
  while ((m = START_RE.exec(folded)) !== null) {
    const startAt = m.index + m[1].length;
    if (startAt < cursor) continue;
    const bodyStart = m.index + m[0].length;
    const endMatch = END_RE.exec(folded.slice(bodyStart));
    if (!endMatch) break;
    const bodyEnd = bodyStart + endMatch.index;
    const table = parseTableBody(text.slice(bodyStart, bodyEnd));
    const after = bodyStart + endMatch.index + endMatch[0].length;
    if (table) {
      segments.push({ type: "text", text: text.slice(cursor, startAt) });
      segments.push({ type: "table", ...table });
      cursor = after;
      found = true;
    }
    START_RE.lastIndex = after;
  }
  if (!found) return null;
  segments.push({ type: "text", text: text.slice(cursor) });
  return segments
    .map((s) => (s.type === "text" ? { ...s, text: s.text.replace(/^\s+|\s+$/g, "") } : s))
    .filter((s) => s.type === "table" || s.text);
}

function escapeHtml(value) {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

const CELL_STYLE = "border:1px solid #000;padding:4px 8px;vertical-align:top";

function tableToHtml({ header, rows }) {
  const cell = (tag, text) =>
    `<${tag} style="${CELL_STYLE}${tag === "th" ? ";font-weight:bold;text-align:left" : ""}">${
      escapeHtml(text) || "&nbsp;"
    }</${tag}>`;
  const head = header ? `<thead><tr>${header.map((c) => cell("th", c)).join("")}</tr></thead>` : "";
  const body = `<tbody>${rows.map((r) => `<tr>${r.map((c) => cell("td", c)).join("")}</tr>`).join("")}</tbody>`;
  return `<table style="border-collapse:collapse">${head}${body}</table>`;
}

// Reserva em texto puro: colunas separadas por tabulação.
function tableToText({ header, rows }) {
  return [...(header ? [header] : []), ...rows].map((r) => r.join("\t")).join("\n");
}

module.exports = { splitDictatedTables, tableToHtml, tableToText, escapeHtml };
