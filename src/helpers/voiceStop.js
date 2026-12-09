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

/** Acompanha os pedaços da prévia e avisa uma vez quando a frase aparece. */
class VoiceStopDetector {
  constructor(phrase) {
    const pattern = phrasePattern(phrase);
    this.regex = pattern ? new RegExp(pattern, "u") : null;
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
    if (this.regex.test(text)) {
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
  if (!m) return text;
  return text.slice(0, m.index).replace(/[\s,;:\-–—]+$/u, "");
}

module.exports = { DEFAULT_STOP_PHRASE, VoiceStopDetector, stripStopPhrase };
