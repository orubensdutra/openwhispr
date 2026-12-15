// Versão personalizada: correções por voz dentro do mesmo ditado.
//
//   "Três fragmentos pardos. Apagar a última frase. Dois fragmentos pardos."
//     → "Dois fragmentos pardos."
//   "Fragmento de fígado medindo 2 cm. Corrigir fígado para baço."
//     → "Fragmento de baço medindo 2 cm."
//
// Comandos (no começo de uma frase; acentos e maiúsculas não importam):
//   apagar a última frase | apagar a frase anterior
//   apagar a última palavra
//   corrigir X para Y | trocar X por Y | substituir X por Y
// O comando vai até o fim da frase e não fica no texto. Só vale para o que foi
// dito antes dele, no mesmo ditado.

function fold(text) {
  return String(text).normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
}

// Um caractere por caractere do texto NFC, para os índices baterem.
function foldKeepLength(text) {
  return Array.from(String(text).normalize("NFC"))
    .map((ch) => {
      const f = fold(ch);
      return f.length === ch.length ? f : ch;
    })
    .join("");
}

const SENTENCE_START = String.raw`(?:^|(?<=[.!?:;\n])\s*)`;
const COMMAND_RE = new RegExp(
  SENTENCE_START +
    String.raw`(?:` +
    String.raw`(?<delSentence>apag(?:ar|a|ue)\s+(?:a\s+)?(?:ultima\s+frase|frase\s+anterior))` +
    String.raw`|(?<delWord>apag(?:ar|a|ue)\s+(?:a\s+)?ultima\s+palavra)` +
    String.raw`|(?<fix>(?:corrigir|corrige|corrija)\s+(?<fixFrom>.+?)\s+para\s*(?<fixTo>[^.!?\n]+?))` +
    String.raw`|(?<swap>(?:trocar|troca|troque|substituir|substitui|substitua)\s+(?<swapFrom>.+?)\s+por\s*(?<swapTo>[^.!?\n]+?))` +
    String.raw`)\s*(?:[.!?]+|(?=\n)|$)`,
  "u"
);

function escapeRegExp(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function deleteLastSentence(before) {
  const trimmed = before.replace(/\s+$/u, "");
  // Fim da frase anterior: o último terminador antes do fim do texto.
  const body = trimmed.replace(/[.!?]+$/u, "");
  const cut = Math.max(
    body.lastIndexOf("."),
    body.lastIndexOf("!"),
    body.lastIndexOf("?"),
    body.lastIndexOf("\n"),
    body.lastIndexOf(":")
  );
  return cut === -1 ? "" : trimmed.slice(0, cut + 1);
}

// Tira a última palavra e a pontuação depois dela, para o ditado continuar a
// mesma frase ("três fragmentos castanhos. Apagar a última palavra. Pardos."
// → "três fragmentos pardos.").
function deleteLastWord(before) {
  const trimmed = before.replace(/\s+$/u, "");
  const punct = /[.!?,;:]+$/u.exec(trimmed);
  const end = punct ? trimmed.slice(0, punct.index) : trimmed;
  const m = /\s*[\p{L}\p{N}][\p{L}\p{N}\-/]*$/u.exec(end);
  if (!m) return before;
  return end.slice(0, m.index);
}

// Primeira letra minúscula, a não ser numa sigla ("HER2", "H. pylori" fica).
function continueSentence(after) {
  return after.replace(/^(\p{Lu})(\p{Ll})/u, (_m, a, b) => a.toLocaleLowerCase("pt-BR") + b);
}

function matchCase(original, replacement) {
  if (
    original &&
    original[0] === original[0].toLocaleUpperCase("pt-BR") &&
    /\p{Lu}/u.test(original[0])
  ) {
    return replacement.charAt(0).toLocaleUpperCase("pt-BR") + replacement.slice(1);
  }
  return replacement;
}

// Troca a última vez que `from` aparece em `before` por `to`.
function replaceLast(before, from, to) {
  const words = fold(from).trim().split(/\s+/).filter(Boolean).map(escapeRegExp);
  if (!words.length) return null;
  const re = new RegExp(`(?<![\\p{L}\\p{N}])${words.join("\\s+")}(?![\\p{L}\\p{N}])`, "gu");
  const folded = foldKeepLength(before);
  let last = null;
  let m;
  while ((m = re.exec(folded)) !== null) last = m;
  if (!last) return null;
  const original = before.slice(last.index, last.index + last[0].length);
  return (
    before.slice(0, last.index) +
    matchCase(original, to.trim()) +
    before.slice(last.index + last[0].length)
  );
}

/**
 * Aplica as correções por voz. Devolve { text, applied }.
 * Um comando que não acha o que corrigir é só retirado do texto.
 */
function applyVoiceCommands(input) {
  let text = typeof input === "string" ? input.normalize("NFC") : "";
  if (!text) return { text, applied: 0 };
  let applied = 0;
  for (let guard = 0; guard < 50; guard++) {
    const m = COMMAND_RE.exec(foldKeepLength(text));
    if (!m) break;
    const start = m.index + (m[0].length - m[0].trimStart().length);
    const end = m.index + m[0].length;
    let before = text.slice(0, start);
    let after = text.slice(end).replace(/^\s+/u, "");
    const g = m.groups;
    let result = null;
    if (g.delSentence) result = deleteLastSentence(before);
    else if (g.delWord) {
      result = deleteLastWord(before);
      if (result !== before && /[\p{L}\p{N}]$/u.test(result)) after = continueSentence(after);
    } else if (g.fix || g.swap) {
      // Pega o trecho no texto original (com acentos e maiúsculas).
      const fromAt = m.index + m[0].indexOf(g.fix ? g.fixFrom : g.swapFrom, m[0].search(/\s/));
      const from = text.slice(fromAt, fromAt + (g.fixFrom ?? g.swapFrom).length);
      const toFolded = g.fixTo ?? g.swapTo;
      const toAt = m.index + m[0].lastIndexOf(toFolded);
      const to = text.slice(toAt, toAt + toFolded.length);
      result = replaceLast(before, from, to);
    }
    if (result !== null) {
      before = result;
      applied++;
    }
    before = before.replace(/\s+$/u, "");
    text = before && after ? `${before} ${after}` : before || after;
  }
  return { text, applied };
}

// "nova linha" / "próxima linha" / "pular linha" → quebra de linha;
// "novo parágrafo" / "próximo parágrafo" → linha em branco.
// Aceita o que o ditado costuma escrever: "Nova linha", "Nova-linha",
// "Novalinha", "Nova, linha" e, como frase sozinha, "Nova Lima" (o reconhecimento
// às vezes troca pelo nome da cidade).
const LINE_BREAK_RE = new RegExp(
  String.raw`[,;:…]?[ \t]*(?<![\p{L}\p{N}])(?:` +
    String.raw`(?<para>(?:novo|proximo)[\s,\-]*paragrafo)` +
    String.raw`|(?:nova|proxima)[\s,\-]*linha` +
    String.raw`|pul(?:ar|a|e)\s+(?:uma\s+)?linha` +
    String.raw`|(?<=^|[.!?…]\s*)nova\s+lima(?=\s*(?:[.!?,;:…]|$))` +
    String.raw`)(?![\p{L}\p{N}])[\s.,;:!…]*`,
  "gu"
);

// Opções (usadas antes da limpeza com IA): `paragraphs: false` deixa "novo
// parágrafo" como palavras; `keepLeading: true` deixa o "nova linha" do começo
// como palavras (a limpeza apara o começo do texto e a quebra se perderia).
// Esses ficam para a etapa de colar.
function applyLineBreaks(input, { paragraphs = true, keepLeading = false } = {}) {
  const text = typeof input === "string" ? input.normalize("NFC") : "";
  if (!text) return { text, applied: 0 };
  const folded = foldKeepLength(text);
  let out = "";
  let cursor = 0;
  let applied = 0;
  LINE_BREAK_RE.lastIndex = 0;
  let m;
  while ((m = LINE_BREAK_RE.exec(folded)) !== null) {
    if (m.groups.para && !paragraphs) continue;
    if (keepLeading && !text.slice(0, m.index).trim()) continue;
    out += text.slice(cursor, m.index).replace(/[ \t]+$/u, "") + (m.groups.para ? "\n\n" : "\n");
    cursor = m.index + m[0].length;
    applied++;
  }
  if (!applied) return { text, applied: 0 };
  out += text.slice(cursor);
  // Cada linha nova começa com maiúscula. Uma quebra no começo fica: "Nova
  // linha" no início do ditado pula para baixo do texto que já está no laudo.
  out = out.replace(/(\n)(\p{Ll})/gu, (_m, nl, ch) => nl + ch.toLocaleUpperCase("pt-BR"));
  return { text: out, applied };
}

/**
 * Etapa antes da limpeza com IA: aplica as correções ("apagar a última frase",
 * "corrigir X para Y") e as quebras "nova linha", e tira a frase de parada, para
 * a IA já receber o texto pronto e não ter como apagar ou trocar os comandos.
 */
function applyBeforeCleanup(input, { voiceCommands = true, voiceStop = false, stopPhrase } = {}) {
  let text = typeof input === "string" ? input : "";
  if (!text) return text;
  if (voiceStop) {
    const { stripStopPhrase } = require("./voiceStop");
    text = stripStopPhrase(text, stopPhrase);
  }
  if (voiceCommands) {
    text = applyVoiceCommands(text).text;
    text = applyLineBreaks(text, { paragraphs: false, keepLeading: true }).text;
  }
  return text;
}

// Palavras (só letras e números) com a posição de cada uma no texto.
function wordsWithPositions(text) {
  const words = [];
  const re = /[\p{L}\p{N}]+/gu;
  const folded = foldKeepLength(text);
  let m;
  while ((m = re.exec(folded)) !== null) words.push({ word: m[0], start: m.index });
  return words;
}

/**
 * Depois da limpeza com IA: a IA costuma juntar as linhas. Recoloca cada quebra
 * que existia antes da limpeza, procurando no texto limpo onde começava a linha
 * seguinte (as 3 primeiras palavras dela; se não achar, 2; depois 1 palavra
 * longa). As quebras que a IA pôs por conta própria saem. Uma quebra cujo
 * começo de linha não aparece mais fica de fora.
 */
function restoreLineBreaks(before, after) {
  if (typeof before !== "string" || typeof after !== "string") return after;
  const lines = before.normalize("NFC").split("\n");
  if (lines.length < 2) return after;
  // As quebras finais são as que foram ditadas: as que a IA pôs ou tirou saem,
  // e as ditadas voltam abaixo.
  let text = after.normalize("NFC").replace(/[ \t]*\n+[ \t]*/g, " ");
  let searchFrom = 0;
  for (let i = 1; i < lines.length; i++) {
    const lineWords = wordsWithPositions(lines[i]).map((w) => w.word);
    // Linha em branco: a quebra dupla vai junto com a próxima linha com texto.
    if (!lineWords.length) continue;
    const blankBefore = lines[i - 1].trim() === "" && i > 1;
    const outWords = wordsWithPositions(text).filter((w) => w.start >= searchFrom);
    let found = null;
    for (const n of [3, 2, 1]) {
      const key = lineWords.slice(0, n);
      if (key.length < n) continue;
      if (n === 1 && key[0].length < 4) break;
      for (let k = 0; k + n <= outWords.length; k++) {
        if (key.every((w, j) => outWords[k + j].word === w)) {
          found = outWords[k];
          break;
        }
      }
      if (found) break;
    }
    if (!found) continue;
    const breaks = blankBefore ? "\n\n" : "\n";
    const head = text.slice(0, found.start).replace(/[ \t]+$/u, "");
    if (!head.endsWith("\n")) {
      text = head + breaks + text.slice(found.start);
      searchFrom = head.length + breaks.length + 1;
    } else {
      searchFrom = found.start + 1;
    }
  }
  return text;
}

module.exports = { applyVoiceCommands, applyLineBreaks, applyBeforeCleanup, restoreLineBreaks };
