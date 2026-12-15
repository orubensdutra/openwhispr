// Regras de formatação (versão personalizada).
//
// Uma regra liga um trecho a uma formatação:
//   - formatos do próprio trecho: maiúsculas, negrito, itálico, sublinhado;
//   - alinhamento (esquerda, centro, direita): o trecho vira um título em parágrafo próprio;
//   - "depois": formatação do texto que vem em seguida, até o próximo título;
//   - "só depois de": a regra só vale se outro trecho já apareceu antes no ditado.
// A colagem leva HTML com a formatação e, como reserva, o texto puro com as maiúsculas.

const fs = require("fs");
const path = require("path");
const { convertMeasures } = require("./measures");
const { joinIdentifiers, fixFrascoColon } = require("./identifiers");
const { DEFAULT_STOP_PHRASE, stripStopPhrase } = require("./voiceStop");
const { applyVoiceCommands, applyLineBreaks } = require("./voiceCommands");
const {
  splitDictatedTables,
  tableToHtml,
  tableToText,
  escapeHtml: escapeTableHtml,
} = require("./dictatedTables");

const FORMATS = ["upper", "bold", "italic", "underline"];
const ALIGNS = ["left", "center", "right"];

// Palavras aceitas na importação em lista (comparadas sem acento e em minúsculas).
const FORMAT_ALIASES = {
  upper: "upper",
  maiusculo: "upper",
  maiuscula: "upper",
  maiusculas: "upper",
  maiusculos: "upper",
  caixaalta: "upper",
  bold: "bold",
  negrito: "bold",
  italic: "italic",
  italico: "italic",
  underline: "underline",
  sublinhado: "underline",
};

const ALIGN_ALIASES = {
  left: "left",
  esquerda: "left",
  aesquerda: "left",
  alinhadoaesquerda: "left",
  center: "center",
  centro: "center",
  centralizado: "center",
  centralizada: "center",
  centralizar: "center",
  right: "right",
  direita: "right",
  adireita: "right",
};

// Palavras de ligação ignoradas na importação ("alinhado à esquerda", "em itálico").
const FILLER_WORDS = new Set([
  "alinhado",
  "alinhada",
  "a",
  "em",
  "e",
  "o",
  "texto",
  "com",
  "na",
  "so",
]);

function stripAccents(value) {
  return String(value).normalize("NFD").replace(/[̀-ͯ]/g, "");
}

function normalizeWord(word) {
  return stripAccents(word)
    .toLowerCase()
    .replace(/[^a-z]/g, "");
}

function foldKey(value) {
  return String(value || "")
    .trim()
    .toLocaleLowerCase("pt-BR");
}

function sanitizeStyle(style) {
  const clean = {};
  for (const key of FORMATS) clean[key] = style?.[key] === true;
  clean.align = ALIGNS.includes(style?.align) ? style.align : "";
  return clean;
}

function styleIsEmpty(style) {
  return !style || (!FORMATS.some((k) => style[k]) && !style.align);
}

// Quantas quebras de linha antes/depois do trecho (0 a 5); null = o padrão.
const MAX_BREAKS = 5;
function cleanBreaks(value) {
  const n = typeof value === "string" ? Number(value.trim()) : value;
  if (n === null || n === undefined || value === "" || !Number.isInteger(n)) return null;
  return Math.max(0, Math.min(MAX_BREAKS, n));
}

function sanitizeRule(rule) {
  if (!rule || typeof rule !== "object") return null;
  const phrase = typeof rule.phrase === "string" ? rule.phrase.trim() : "";
  if (!phrase) return null;
  const head = sanitizeStyle(rule);
  const body =
    rule.body && !styleIsEmpty(sanitizeStyle(rule.body)) ? sanitizeStyle(rule.body) : null;
  const breaksBefore = cleanBreaks(rule.breaksBefore);
  const breaksAfter = cleanBreaks(rule.breaksAfter);
  if (styleIsEmpty(head) && !body && breaksBefore === null && breaksAfter === null) return null;
  const onlyAfter = typeof rule.onlyAfter === "string" ? rule.onlyAfter.trim() : "";
  const sameLine = rule.sameLine === true && Boolean(head.align);
  const titleWord = rule.titleWord === true;
  return { phrase, ...head, body, onlyAfter, sameLine, breaksBefore, breaksAfter, titleWord };
}

function sanitizeRules(rules) {
  if (!Array.isArray(rules)) return [];
  const seen = new Map();
  for (const rule of rules) {
    const clean = sanitizeRule(rule);
    if (!clean) continue;
    // Um trecho repetido fica com a última regra.
    seen.set(foldKey(clean.phrase), clean);
  }
  return [...seen.values()];
}

function parseStyleWords(text, unknown) {
  const style = {};
  const words = String(text)
    .split(/[,;+/\s]+/)
    .map(normalizeWord)
    .filter(Boolean);
  for (const word of words) {
    if (FORMAT_ALIASES[word]) style[FORMAT_ALIASES[word]] = true;
    else if (ALIGN_ALIASES[word]) style.align = ALIGN_ALIASES[word];
    else if (word === "mesmalinha" || word === "linha" || word === "mesma") style.sameLine = true;
    // "com título": a regra só vale quando se diz "título" antes do trecho.
    else if (word === "titulo") style.titleWord = true;
    else if (!FILLER_WORDS.has(word)) unknown.push(word);
  }
  return style;
}

const BREAK_LABELS = {
  quebrasdepois: "breaksAfter",
  quebradepois: "breaksAfter",
  linhasdepois: "breaksAfter",
  quebrasantes: "breaksBefore",
  quebraantes: "breaksBefore",
  linhasantes: "breaksBefore",
};

// Importação em lista: uma regra por linha, partes separadas por "|".
//   MACROSCOPIA | maiúsculo, negrito, centralizado
//   CONCLUSÃO | maiúsculo, negrito, centralizado | depois: maiúsculo, negrito, esquerda
//   NOTA | negrito, esquerda | depois: itálico | só depois de: conclusão
function parseRulesText(text) {
  const rules = [];
  const errors = [];
  const lines = String(text || "").split(/\r?\n/);
  lines.forEach((rawLine, index) => {
    const line = rawLine.trim();
    if (!line || line.startsWith("#")) return;
    const parts = line.split("|").map((p) => p.trim());
    if (parts.length < 2) {
      errors.push({ line: index + 1, text: line, reason: "sem '|' separando trecho e formatos" });
      return;
    }
    const [phrase, ...rest] = parts;
    const unknown = [];
    const rule = { phrase };
    for (const part of rest) {
      const m = /^([^:]+):\s*(.*)$/.exec(part);
      const label = m ? normalizeWord(m[1]) : "";
      if (m && (label === "depois" || label === "textodepois" || label === "seguinte")) {
        rule.body = parseStyleWords(m[2], unknown);
      } else if (m && (label === "sodepoisde" || label === "apenasdepoisde" || label === "apos")) {
        rule.onlyAfter = m[2].trim();
      } else if (m && BREAK_LABELS[label]) {
        const n = parseInt(m[2], 10);
        if (Number.isInteger(n)) rule[BREAK_LABELS[label]] = n;
        else unknown.push(m[2].trim() || label);
      } else {
        Object.assign(rule, parseStyleWords(part, unknown));
      }
    }
    const clean = sanitizeRule(rule);
    if (!clean) {
      errors.push({
        line: index + 1,
        text: line,
        reason: phrase ? "nenhum formato reconhecido" : "trecho vazio",
      });
      return;
    }
    if (unknown.length) {
      errors.push({
        line: index + 1,
        text: line,
        reason: `palavra não reconhecida: ${unknown.join(", ")}`,
        imported: true,
      });
    }
    rules.push(clean);
  });
  return { rules: sanitizeRules(rules), errors };
}

const FORMAT_NAMES = {
  upper: "maiúsculo",
  bold: "negrito",
  italic: "itálico",
  underline: "sublinhado",
};
const ALIGN_NAMES = { left: "esquerda", center: "centralizado", right: "direita" };

function describeStyle(style) {
  const words = FORMATS.filter((k) => style[k]).map((k) => FORMAT_NAMES[k]);
  if (style.align) words.push(ALIGN_NAMES[style.align]);
  return words.join(", ");
}

function rulesToText(rules) {
  return sanitizeRules(rules)
    .map((rule) => {
      const parts = [rule.phrase];
      const head = describeStyle(rule);
      if (head) parts.push(rule.sameLine ? `${head}, mesma linha` : head);
      if (rule.body) parts.push(`depois: ${describeStyle(rule.body)}`);
      if (rule.onlyAfter) parts.push(`só depois de: ${rule.onlyAfter}`);
      if (rule.titleWord) parts.push("com título");
      if (rule.breaksBefore !== null) parts.push(`quebras antes: ${rule.breaksBefore}`);
      if (rule.breaksAfter !== null) parts.push(`quebras depois: ${rule.breaksAfter}`);
      return parts.join(" | ");
    })
    .join("\n");
}

function escapeRegExp(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function escapeHtml(value) {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

// Permite pequenas diferenças de espaçamento no ditado.
function phrasePattern(phrase) {
  const parts = phrase.split(/\s+/).filter(Boolean).map(escapeRegExp);
  let body = parts.join("\\s+");
  // Fronteira de palavra que entende acentos: "ia" não casa dentro de "biópsia".
  if (/^[\p{L}\p{N}]/u.test(phrase)) body = `(?<![\\p{L}\\p{N}])${body}`;
  if (/[\p{L}\p{N}]$/u.test(phrase)) body = `${body}(?![\\p{L}\\p{N}])`;
  return body;
}

// Acha os trechos no texto. Trechos mais longos ganham quando se sobrepõem.
function findMatches(text, rules) {
  const ordered = [...rules].sort((a, b) => b.phrase.length - a.phrase.length);
  const taken = [];
  for (const rule of ordered) {
    // "com título": só casa com "título" dito antes ("Título: material"), e a
    // palavra "título" sai do texto.
    const pattern = rule.titleWord
      ? `(?<![\\p{L}\\p{N}])t[ií]tulo[\\s,:.\\-–—]*(${phrasePattern(rule.phrase)})`
      : phrasePattern(rule.phrase);
    const re = new RegExp(pattern, "giu");
    let m;
    while ((m = re.exec(text)) !== null) {
      if (m[0].length === 0) {
        re.lastIndex++;
        continue;
      }
      const start = m.index;
      const end = start + m[0].length;
      const pieceStart = rule.titleWord ? end - m[1].length : start;
      if (!taken.some((t) => start < t.end && end > t.start)) {
        taken.push({ start, end, pieceStart, rule });
      }
    }
  }
  taken.sort((a, b) => a.start - b.start);
  // "Só depois de": exige que o outro trecho tenha aparecido antes.
  const seen = new Set();
  const kept = [];
  for (const match of taken) {
    const { rule } = match;
    if (rule.onlyAfter && !seen.has(foldKey(rule.onlyAfter))) continue;
    kept.push(match);
    seen.add(foldKey(rule.phrase));
  }
  return kept;
}

function mergeStyles(base, extra) {
  const merged = {};
  for (const key of FORMATS) merged[key] = Boolean(base?.[key] || extra?.[key]);
  return merged;
}

function wrapInline(html, style) {
  let out = html;
  if (style.underline) out = `<u>${out}</u>`;
  if (style.italic) out = `<i>${out}</i>`;
  if (style.bold) out = `<b>${out}</b>`;
  return out;
}

function casePiece(piece, style) {
  return style?.upper ? piece.toLocaleUpperCase("pt-BR") : piece;
}

/**
 * Aplica as regras ao texto ditado.
 * Retorna { text, html, matched }. html é null quando nada casou.
 */
function applyFormattingRules(input, rules) {
  const text = typeof input === "string" ? input : "";
  const clean = sanitizeRules(rules);
  if (!text || clean.length === 0) return { text, html: null, matched: 0 };
  const matches = findMatches(text, clean);
  if (matches.length === 0) return { text, html: null, matched: 0 };

  const blockMode = matches.some(({ rule }) => rule.align || rule.body);

  // Parágrafos: { align, runs: [{ text, style }] }
  const paragraphs = [];
  let current = { align: "", runs: [] };
  let bodyStyle = null;
  let capitalizeNext = false;
  const pushRun = (rawPiece, style) => {
    let piece = rawPiece;
    if (!piece) return;
    if (capitalizeNext) {
      // Só a primeira letra quando o texto começa por letra ("3 fragmentos" fica como está).
      piece = piece.replace(/^(\s*)(\p{L})/u, (_m, sp, ch) => sp + ch.toLocaleUpperCase("pt-BR"));
      capitalizeNext = false;
    }
    // Quebras de linha dentro do texto viram novos parágrafos com o mesmo alinhamento.
    const lines = piece.split(/\r?\n/);
    lines.forEach((line, i) => {
      if (i > 0) {
        paragraphs.push(current);
        current = { align: current.align, runs: [] };
      }
      if (line) current.runs.push({ text: line, style });
    });
  };
  const closeParagraph = (nextAlign) => {
    if (current.runs.length) paragraphs.push(current);
    current = { align: nextAlign || "", runs: [] };
  };
  const trimCurrentEnd = () => {
    const last = current.runs[current.runs.length - 1];
    if (last) last.text = last.text.replace(/\s+$/, "");
  };
  const hasContent = () => paragraphs.length > 0 || current.runs.some((r) => r.text.trim() !== "");
  const pushEmptyLines = (n) => {
    for (let k = 0; k < n; k++) paragraphs.push({ align: "", runs: [] });
  };
  // Pontuação logo depois do trecho (":" ou ".") vai junto com ele, e os
  // espaços até o texto seguinte saem.
  const absorbTail = (end) => {
    const tail = /^\s*[:.\-–—]?/.exec(text.slice(end))[0];
    const spaces = /^\s*/.exec(text.slice(end + tail.length))[0];
    return { punct: tail.trim(), next: end + tail.length + spaces.length };
  };

  let cursor = 0;
  for (const { start, end, pieceStart, rule } of matches) {
    pushRun(casePiece(text.slice(cursor, start), bodyStyle), bodyStyle || {});
    let headEnd = end;
    const isBlock = Boolean(rule.align || rule.body);
    let piece = text.slice(pieceStart ?? start, end);
    if (isBlock && rule.align) {
      // Título em parágrafo próprio: leva a pontuação logo depois (":" ou ".") e
      // descarta espaços até o texto seguinte.
      const tail = absorbTail(end);
      piece += tail.punct;
      headEnd = tail.next;
      // Texto antes do título fica no parágrafo anterior, sem espaço sobrando no fim.
      trimCurrentEnd();
      const hadContent = hasContent();
      closeParagraph(rule.align);
      // "quebras antes": o título já começa em linha nova; o resto são linhas em branco.
      if (hadContent) pushEmptyLines(Math.max(1, rule.breaksBefore ?? 1) - 1);
      const headStyle = mergeStyles(rule, null);
      current.runs.push({ text: casePiece(piece, rule), style: headStyle });
      const after = rule.breaksAfter ?? (rule.sameLine ? 0 : 1);
      if (after === 0) {
        current.runs.push({ text: " ", style: {} });
      } else {
        closeParagraph(rule.body?.align || "");
        pushEmptyLines(after - 1);
      }
      capitalizeNext = true;
      bodyStyle = rule.body ? sanitizeStyle(rule.body) : null;
    } else if (rule.breaksBefore || rule.breaksAfter) {
      // Trecho no meio do texto com quebras de linha antes e/ou depois.
      const style = mergeStyles(bodyStyle, rule);
      if (rule.breaksBefore && hasContent()) {
        trimCurrentEnd();
        paragraphs.push(current);
        pushEmptyLines(rule.breaksBefore - 1);
        current = { align: current.align, runs: [] };
      }
      if (rule.breaksAfter) {
        const tail = absorbTail(end);
        piece += tail.punct;
        headEnd = tail.next;
      }
      current.runs.push({ text: casePiece(piece, style.upper ? style : null), style });
      if (rule.body) bodyStyle = sanitizeStyle(rule.body);
      if (rule.breaksAfter) {
        paragraphs.push(current);
        pushEmptyLines(rule.breaksAfter - 1);
        current = { align: rule.body?.align || "", runs: [] };
        capitalizeNext = true;
      }
    } else {
      // Trecho dentro do texto: soma a formatação do trecho à do texto em volta.
      const style = mergeStyles(bodyStyle, rule);
      current.runs.push({ text: casePiece(piece, style.upper ? style : null), style });
      if (rule.body) {
        bodyStyle = sanitizeStyle(rule.body);
        if (rule.body.align) closeParagraph(rule.body.align);
      }
    }
    cursor = headEnd;
  }
  pushRun(casePiece(text.slice(cursor), bodyStyle), bodyStyle || {});
  if (current.runs.length) paragraphs.push(current);

  const plain = paragraphs.map((p) => p.runs.map((r) => r.text).join("")).join("\n");
  const runsHtml = (p) => p.runs.map((r) => wrapInline(escapeHtml(r.text), r.style)).join("");

  let html;
  if (blockMode) {
    // Linhas seguidas sem alinhamento ficam num parágrafo só, separadas por <br>:
    // o editor do Cosmos põe espaço entre parágrafos, e cada quebra viraria
    // uma linha a mais. Títulos alinhados e linhas em branco têm parágrafo próprio.
    // Linhas em branco também viram <br> dentro do parágrafo (um parágrafo vazio
    // somaria o espaço do editor e pareceria duas linhas).
    const blocks = [];
    let group = [];
    const flush = () => {
      if (!group.length) return;
      // Um <br> no fim do parágrafo não aparece: linha em branco no fim leva um a mais.
      const trailingBlank = group[group.length - 1] === "";
      blocks.push(`<p style="margin:0">${group.join("<br>")}${trailingBlank ? "<br>" : ""}</p>`);
      group = [];
    };
    for (const p of paragraphs) {
      const inner = runsHtml(p);
      if (!p.align) {
        group.push(inner);
        continue;
      }
      flush();
      blocks.push(`<p style="text-align:${p.align};margin:0">${inner || "<br>"}</p>`);
    }
    flush();
    html = blocks.join("");
  } else {
    html = `<span>${paragraphs.map(runsHtml).join("<br>")}</span>`;
  }
  return { text: plain, html, matched: matches.length };
}

function cleanStopPhrase(value) {
  const phrase = typeof value === "string" ? value.trim().slice(0, 60) : "";
  return phrase || DEFAULT_STOP_PHRASE;
}

class FormattingRulesStore {
  constructor(filePath) {
    this.filePath = filePath;
    this.cache = null;
  }

  static forUserData(userDataDir) {
    return new FormattingRulesStore(path.join(userDataDir, "formatting-rules.json"));
  }

  load() {
    if (this.cache) return this.cache;
    try {
      const raw = JSON.parse(fs.readFileSync(this.filePath, "utf8"));
      this.cache = {
        enabled: raw.enabled !== false,
        measures: raw.measures !== false,
        tables: raw.tables !== false,
        voiceStop: raw.voiceStop === true,
        voiceCommands: raw.voiceCommands !== false,
        identifiers: raw.identifiers !== false,
        voiceStopPhrase: cleanStopPhrase(raw.voiceStopPhrase),
        rules: sanitizeRules(raw.rules),
      };
    } catch {
      this.cache = {
        enabled: true,
        measures: true,
        tables: true,
        voiceStop: false,
        voiceStopPhrase: DEFAULT_STOP_PHRASE,
        voiceCommands: true,
        identifiers: true,
        rules: [],
      };
    }
    return this.cache;
  }

  save(next) {
    const value = {
      enabled: next?.enabled !== false,
      measures: next?.measures !== false,
      tables: next?.tables !== false,
      voiceStop: next?.voiceStop === true,
      voiceCommands: next?.voiceCommands !== false,
      identifiers: next?.identifiers !== false,
      voiceStopPhrase: cleanStopPhrase(next?.voiceStopPhrase),
      rules: sanitizeRules(next?.rules),
    };
    fs.mkdirSync(path.dirname(this.filePath), { recursive: true });
    const tmp = `${this.filePath}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(value, null, 2), "utf8");
    fs.renameSync(tmp, this.filePath);
    this.cache = value;
    return value;
  }

  format(rawText) {
    const {
      enabled,
      measures,
      tables,
      voiceStop,
      voiceStopPhrase,
      voiceCommands,
      identifiers,
      rules,
    } = this.load();
    // Versão personalizada: um trecho com parênteses ditado onde o ditado já
    // pôs parênteses sai dobrado — "(uma cruz)" vira "((+/+++))". Junta em um só.
    let text =
      typeof rawText === "string" ? rawText.replace(/\(\s*\(([^()]*)\)\s*\)/g, "($1)") : rawText;
    // Versão personalizada: a frase de parada ("fim do ditado") não vai para o laudo.
    if (voiceStop && typeof text === "string") text = stripStopPhrase(text, voiceStopPhrase);
    // Mais de uma linha em branco seguida vira uma só (a limpeza com IA às vezes
    // acrescenta). Uma linha em branco ditada ("nova linha, nova linha" ou "novo
    // parágrafo") fica.
    if (typeof text === "string") text = text.replace(/\n(?:[ \t]*\r?\n){2,}[ \t]*/g, "\n\n");
    // Versão personalizada: "apagar a última frase", "corrigir X para Y"…
    if (voiceCommands && typeof text === "string") {
      text = applyLineBreaks(applyVoiceCommands(text).text).text;
    }
    // Versão personalizada: medidas ditadas ("um por zero vírgula um
    // centímetro" → "1,0 x 0,1 cm") antes das regras de formatação.
    // Números de frasco e identificadores ditados em grupos ficam "corridos"
    // ("244-94-13" → "2449413") antes da conversão de medidas.
    if (identifiers && typeof text === "string") {
      text = fixFrascoColon(joinIdentifiers(text).text).text;
    }
    const converted = measures ? convertMeasures(text) : { text, converted: 0 };
    const extra = { measures: converted.converted, tables: 0 };
    const segments = tables ? splitDictatedTables(converted.text) : null;
    if (!segments) {
      const result = enabled
        ? applyFormattingRules(converted.text, rules)
        : { text: converted.text, html: null, matched: 0 };
      // Texto com quebra de linha e sem nenhuma regra: manda mesmo assim em HTML
      // com <br>, para o Cosmos não transformar cada linha em parágrafo.
      if (!result.html && /\n/.test(result.text)) {
        result.html = `<span>${escapeTableHtml(result.text).replace(/\r?\n/g, "<br>")}</span>`;
      }
      return { ...result, ...extra };
    }
    // Com tabela ditada: cada trecho de texto passa pelas regras, e a tabela
    // entra como tabela HTML no meio deles.
    const plain = [];
    const html = [];
    let matched = 0;
    for (const segment of segments) {
      if (segment.type === "table") {
        extra.tables++;
        plain.push(tableToText(segment));
        html.push(tableToHtml(segment));
        continue;
      }
      const result = enabled
        ? applyFormattingRules(segment.text, rules)
        : { text: segment.text, html: null, matched: 0 };
      matched += result.matched;
      plain.push(result.text);
      html.push(
        result.html ||
          `<p style="margin:0">${escapeTableHtml(result.text).replace(/\r?\n/g, "<br>")}</p>`
      );
    }
    return { text: plain.join("\n"), html: `<div>${html.join("")}</div>`, matched, ...extra };
  }
}

module.exports = {
  FORMATS,
  ALIGNS,
  applyFormattingRules,
  parseRulesText,
  rulesToText,
  describeStyle,
  sanitizeRules,
  FormattingRulesStore,
};
