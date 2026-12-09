// Versão personalizada: encerrar o ditado por voz.
//
// Enquanto se dita, a prévia local transcreve pedaços de ~1,5 s. Os últimos
// pedaços são juntados e comparados com a frase de parada ("fim do ditado").
// Quando ela aparece, o ditado é encerrado como se o atalho fosse apertado, e
// a frase é tirada do fim do texto antes de colar.

const DEFAULT_STOP_PHRASE = "fim do ditado";
const RECENT_PIECES = 3;

function fold(text) {
  return String(text).normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
}

// Mantém um caractere por caractere do texto NFC, para os índices baterem.
function foldKeepLength(text) {
  return Array.from(String(text).normalize("NFC"))
    .map((ch) => {
      const f = fold(ch);
      return f.length === ch.length ? f : ch;
    })
    .join("");
}

function phraseWords(phrase) {
  return fold(phrase || DEFAULT_STOP_PHRASE)
    .replace(/[^\p{L}\p{N}\s]/gu, " ")
    .split(/\s+/)
    .filter(Boolean);
}

function escapeRegExp(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

// Palavras da frase separadas por espaço ou pontuação ("Fim, do ditado.").
function phrasePattern(phrase) {
  const words = phraseWords(phrase);
  if (!words.length) return null;
  return `(?<![\\p{L}\\p{N}])${words.map(escapeRegExp).join("[\\s\\p{P}]+")}(?![\\p{L}\\p{N}])`;
}

// Só as letras e números, sem espaços: "Fim do di" + "tado." → "fimdoditado".
// Os pedaços da prévia cortam palavras ao meio, então a comparação ignora espaços.
function lettersOnly(text) {
  return fold(text).replace(/[^\p{L}\p{N}]/gu, "");
}

function editDistance(a, b) {
  const prev = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    let diag = prev[0];
    prev[0] = i;
    for (let j = 1; j <= b.length; j++) {
      const temp = prev[j];
      prev[j] = Math.min(prev[j] + 1, prev[j - 1] + 1, diag + (a[i - 1] === b[j - 1] ? 0 : 1));
      diag = temp;
    }
  }
  return prev[b.length];
}

// Tolerância: até 1 letra diferente em frases curtas, 2 nas mais longas
// ("fim de ditado", "fim do ditada").
function tolerance(target) {
  return target.length >= 10 ? 2 : target.length >= 6 ? 1 : 0;
}

// A frase aparece em `haystack` (só letras), com a tolerância acima?
function containsApprox(haystack, target) {
  if (!target) return false;
  if (haystack.includes(target)) return true;
  const tol = tolerance(target);
  if (!tol) return false;
  for (let len = target.length - tol; len <= target.length + tol; len++) {
    if (len <= 0) continue;
    for (let i = 0; i + len <= haystack.length; i++) {
      if (editDistance(haystack.slice(i, i + len), target) <= tol) return true;
    }
  }
  return false;
}

/** Acompanha os pedaços da prévia e avisa uma vez quando a frase aparece. */
class VoiceStopDetector {
  constructor(phrase) {
    const pattern = phrasePattern(phrase);
    this.regex = pattern ? new RegExp(pattern, "u") : null;
    this.target = lettersOnly(phraseWords(phrase).join(""));
    this.recent = [];
    this.fired = false;
  }

  /** Pedaço novo (modo em pedaços). Devolve true na primeira vez que a frase aparece. */
  addPiece(text) {
    if (!this.regex || this.fired || !text) return false;
    this.recent.push(fold(text));
    if (this.recent.length > RECENT_PIECES) this.recent.shift();
    return this._check(this.recent.join(" "));
  }

  /** Texto acumulado inteiro (modo em tempo real). */
  setText(text) {
    if (!this.regex || this.fired || !text) return false;
    return this._check(fold(text).slice(-200));
  }

  _check(text) {
    // Olha só o fim (as últimas ~60 letras), onde a frase de parada aparece.
    if (this.regex.test(text) || containsApprox(lettersOnly(text).slice(-60), this.target)) {
      this.fired = true;
      return true;
    }
    return false;
  }
}

/** Tira a frase de parada do fim do texto (com a pontuação em volta). */
function stripStopPhrase(input, phrase) {
  const text = typeof input === "string" ? input.normalize("NFC") : input;
  if (!text) return text;
  const pattern = phrasePattern(phrase);
  if (!pattern) return text;
  const re = new RegExp(`[\\s,;:\\-–—]*${pattern}[\\s\\p{P}]*$`, "u");
  const m = re.exec(foldKeepLength(text));
  if (m) return text.slice(0, m.index).replace(/[\s,;:\-–—]+$/u, "");
  // Variação ("Fim de ditado.", "fim do ditada"): procura, entre os começos de
  // palavra perto do fim, o trecho final parecido com a frase.
  const target = lettersOnly(phraseWords(phrase).join(""));
  const tol = tolerance(target);
  if (!tol) return text;
  const starts = [];
  const wordStart = /(?<![\p{L}\p{N}])[\p{L}\p{N}]/gu;
  let w;
  while ((w = wordStart.exec(text)) !== null) starts.push(w.index);
  for (const start of starts.slice(-6)) {
    const tail = lettersOnly(text.slice(start));
    if (Math.abs(tail.length - target.length) <= tol && editDistance(tail, target) <= tol) {
      return text.slice(0, start).replace(/[\s,;:\-–—]+$/u, "");
    }
  }
  return text;
}

module.exports = { DEFAULT_STOP_PHRASE, VoiceStopDetector, stripStopPhrase };
