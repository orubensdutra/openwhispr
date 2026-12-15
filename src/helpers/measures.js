// Versão personalizada: conversão automática de medidas ditadas.
//
//   "um por zero vírgula um centímetro"            → "1,0 x 0,1 cm"
//   "três vírgula cinco por dois por um centímetro" → "3,5 x 2,0 x 1,0 cm"
//   "1 por 0,1 centímetro"                          → "1,0 x 0,1 cm"
//   "doze micrômetros"                              → "12,0 µm"
//   "trinta e dois gramas" / "32 g"                 → "32,0 g"
//
// Só converte quando a sequência termina numa unidade (cm, mm, µm), para não
// mexer em "um fragmento" ou "dois cortes". Todo número sai com pelo menos uma
// casa decimal; decimais ditados são mantidos como foram ditos (0,25).

const UNITS = {
  centimetro: "cm",
  centimetros: "cm",
  cm: "cm",
  milimetro: "mm",
  milimetros: "mm",
  mm: "mm",
  micrometro: "µm",
  micrometros: "µm",
  micron: "µm",
  microns: "µm",
  micra: "µm",
  µm: "µm",
  μm: "µm",
  // Pesos (também sempre com uma casa decimal).
  grama: "g",
  gramas: "g",
  g: "g",
  gr: "g",
  miligrama: "mg",
  miligramas: "mg",
  mg: "mg",
  quilo: "kg",
  quilos: "kg",
  quilograma: "kg",
  quilogramas: "kg",
  kg: "kg",
};

const UNIT_WORDS = {
  zero: 0,
  um: 1,
  uma: 1,
  dois: 2,
  duas: 2,
  tres: 3,
  quatro: 4,
  cinco: 5,
  seis: 6,
  sete: 7,
  oito: 8,
  nove: 9,
};
const TEEN_WORDS = {
  dez: 10,
  onze: 11,
  doze: 12,
  treze: 13,
  quatorze: 14,
  catorze: 14,
  quinze: 15,
  dezesseis: 16,
  dezasseis: 16,
  dezessete: 17,
  dezassete: 17,
  dezoito: 18,
  dezenove: 19,
  dezanove: 19,
};
const TENS_WORDS = {
  vinte: 20,
  trinta: 30,
  quarenta: 40,
  cinquenta: 50,
  sessenta: 60,
  setenta: 70,
  oitenta: 80,
  noventa: 90,
};
const HUNDREDS_WORDS = {
  cem: 100,
  cento: 100,
  duzentos: 200,
  trezentos: 300,
  quatrocentos: 400,
  quinhentos: 500,
  seiscentos: 600,
  setecentos: 700,
  oitocentos: 800,
  novecentos: 900,
};

const SEPARATORS = new Set(["por", "x", "×", "vezes"]);
const DECIMAL_WORDS = new Set(["virgula", "ponto"]);

function fold(word) {
  return word.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
}

// Palavras, números em algarismos (com vírgula ou ponto decimal) e "×".
function tokenize(text) {
  const tokens = [];
  const re = /(\d+(?:[.,]\d+)?)|([\p{L}µμ]+)|(×)/gu;
  let m;
  while ((m = re.exec(text)) !== null) {
    const raw = m[0];
    tokens.push({
      raw,
      start: m.index,
      end: m.index + raw.length,
      digits: m[1] !== undefined,
      key: m[1] !== undefined ? raw : fold(raw),
    });
  }
  return tokens;
}

// Entre dois tokens só pode haver espaço (e, no máximo, uma vírgula solta
// antes de "por"/"x" não é aceita: a medida tem de ser contínua).
function gapIsBlank(text, a, b) {
  return /^\s*$/.test(text.slice(a.end, b.start));
}

// Lê um inteiro por extenso a partir de tokens[i]. Devolve { value, next } ou null.
function parseIntegerWords(tokens, i, text) {
  let value = 0;
  let pos = i;
  let used = false;
  const word = (p) => (p < tokens.length ? tokens[p].key : null);
  const joinedWithE = (p) =>
    word(p) === "e" &&
    p + 1 < tokens.length &&
    gapIsBlank(text, tokens[p - 1], tokens[p]) &&
    gapIsBlank(text, tokens[p], tokens[p + 1]);

  if (HUNDREDS_WORDS[word(pos)] !== undefined) {
    value += HUNDREDS_WORDS[word(pos)];
    pos++;
    used = true;
    if (word(pos - 1) === "cem") return { value, next: pos };
    if (!joinedWithE(pos)) return { value, next: pos };
    pos++;
  }
  if (TENS_WORDS[word(pos)] !== undefined) {
    value += TENS_WORDS[word(pos)];
    pos++;
    used = true;
    if (joinedWithE(pos) && UNIT_WORDS[word(pos + 1)] !== undefined && word(pos + 1) !== "zero") {
      value += UNIT_WORDS[word(pos + 1)];
      pos += 2;
    }
    return { value, next: pos };
  }
  if (TEEN_WORDS[word(pos)] !== undefined) {
    return { value: value + TEEN_WORDS[word(pos)], next: pos + 1 };
  }
  if (UNIT_WORDS[word(pos)] !== undefined) {
    if (used && word(pos) === "zero") return null;
    return { value: value + UNIT_WORDS[word(pos)], next: pos + 1 };
  }
  // "cento e" sem nada depois: volta para antes do "e".
  return used ? { value, next: pos - 1 } : null;
}

// Parte decimal depois de "vírgula": algarismos, dígitos falados um a um
// ("zero cinco" → "05") ou um número por extenso ("vinte e cinco" → "25").
function parseDecimalPart(tokens, i, text) {
  const t = tokens[i];
  if (!t) return null;
  if (t.digits && /^\d+$/.test(t.raw)) return { digits: t.raw, next: i + 1 };
  let digits = "";
  let pos = i;
  while (
    pos < tokens.length &&
    UNIT_WORDS[tokens[pos].key] !== undefined &&
    (pos === i || gapIsBlank(text, tokens[pos - 1], tokens[pos]))
  ) {
    digits += String(UNIT_WORDS[tokens[pos].key]);
    pos++;
  }
  if (digits.length >= 2) return { digits, next: pos };
  const words = parseIntegerWords(tokens, i, text);
  if (words) return { digits: String(words.value), next: words.next };
  return null;
}

// Lê um número (algarismos ou por extenso, com vírgula decimal opcional).
function parseNumber(tokens, i, text) {
  const t = tokens[i];
  if (!t) return null;
  let intPart;
  let decimals = null;
  let next;
  if (t.digits) {
    const [a, b] = t.raw.split(/[.,]/);
    intPart = a;
    decimals = b ?? null;
    next = i + 1;
  } else {
    const words = parseIntegerWords(tokens, i, text);
    if (!words) return null;
    intPart = String(words.value);
    next = words.next;
  }
  if (decimals === null && next < tokens.length && DECIMAL_WORDS.has(tokens[next].key)) {
    if (gapIsBlank(text, tokens[next - 1], tokens[next])) {
      const dec = parseDecimalPart(tokens, next + 1, text);
      if (dec && gapIsBlank(text, tokens[next], tokens[next + 1])) {
        decimals = dec.digits;
        next = dec.next;
      }
    }
  }
  // "um e meio" → 1,5
  if (
    decimals === null &&
    tokens[next]?.key === "e" &&
    tokens[next + 1]?.key === "meio" &&
    gapIsBlank(text, tokens[next - 1], tokens[next]) &&
    gapIsBlank(text, tokens[next], tokens[next + 1])
  ) {
    decimals = "5";
    next += 2;
  }
  return { intPart: String(Number(intPart)), decimals, next };
}

function formatNumber({ intPart, decimals }) {
  return `${intPart},${decimals && decimals.length ? decimals : "0"}`;
}

// Tenta ler uma medida começando em tokens[i].
function parseMeasure(tokens, i, text) {
  const parts = [];
  let pos = i;
  for (;;) {
    const num = parseNumber(tokens, pos, text);
    if (!num) return null;
    if (pos > i && !gapIsBlank(text, tokens[pos - 1], tokens[pos])) return null;
    pos = num.next;
    // "noventa por cento" → "90%" (só um número, sem casa decimal obrigatória).
    if (
      parts.length === 0 &&
      tokens[pos]?.key === "por" &&
      tokens[pos + 1]?.key === "cento" &&
      gapIsBlank(text, tokens[pos - 1], tokens[pos]) &&
      gapIsBlank(text, tokens[pos], tokens[pos + 1])
    ) {
      const value = num.decimals ? `${num.intPart},${num.decimals}` : num.intPart;
      return { start: tokens[i].start, end: tokens[pos + 1].end, text: `${value}%`, next: pos + 2 };
    }
    let unit = null;
    if (tokens[pos] && UNITS[tokens[pos].key] && gapIsBlank(text, tokens[pos - 1], tokens[pos])) {
      unit = UNITS[tokens[pos].key];
      pos++;
    }
    parts.push({ num, unit });
    const sep = tokens[pos];
    if (
      sep &&
      SEPARATORS.has(sep.key) &&
      gapIsBlank(text, tokens[pos - 1], sep) &&
      tokens[pos + 1] &&
      gapIsBlank(text, sep, tokens[pos + 1]) &&
      parseNumber(tokens, pos + 1, text)
    ) {
      pos++;
      continue;
    }
    break;
  }
  const last = parts[parts.length - 1];
  if (!last.unit) return null;
  // Uma só medida tem de ser número + unidade; várias, separadas por "por"/"x".
  const units = parts.map((p) => p.unit).filter(Boolean);
  const sameUnit = units.every((u) => u === last.unit);
  const pieces = parts.map((p) => {
    const value = formatNumber(p.num);
    return sameUnit ? value : `${value} ${p.unit ?? last.unit}`;
  });
  const formatted = sameUnit ? `${pieces.join(" x ")} ${last.unit}` : pieces.join(" x ");
  return { start: tokens[i].start, end: tokens[pos - 1].end, text: formatted, next: pos };
}

// Número em algarismos antes de "fragmento(s)" vai por extenso:
// "3 fragmentos" → "três fragmentos", "1 fragmento" → "um fragmento".
const UNITS_TEXT = [
  "zero",
  "um",
  "dois",
  "três",
  "quatro",
  "cinco",
  "seis",
  "sete",
  "oito",
  "nove",
];
const TEENS_TEXT = [
  "dez",
  "onze",
  "doze",
  "treze",
  "quatorze",
  "quinze",
  "dezesseis",
  "dezessete",
  "dezoito",
  "dezenove",
];
const TENS_TEXT = [
  "",
  "",
  "vinte",
  "trinta",
  "quarenta",
  "cinquenta",
  "sessenta",
  "setenta",
  "oitenta",
  "noventa",
];
const HUNDREDS_TEXT = [
  "",
  "cento",
  "duzentos",
  "trezentos",
  "quatrocentos",
  "quinhentos",
  "seiscentos",
  "setecentos",
  "oitocentos",
  "novecentos",
];

function numberToWords(n) {
  if (n < 10) return UNITS_TEXT[n];
  if (n < 20) return TEENS_TEXT[n - 10];
  if (n < 100) {
    const unit = n % 10;
    return TENS_TEXT[Math.floor(n / 10)] + (unit ? ` e ${UNITS_TEXT[unit]}` : "");
  }
  if (n === 100) return "cem";
  const rest = n % 100;
  return HUNDREDS_TEXT[Math.floor(n / 100)] + (rest ? ` e ${numberToWords(rest)}` : "");
}

function fragmentCountsToWords(text) {
  let converted = 0;
  const out = text.replace(
    /(?<![\d.,\p{L}])(\d{1,3})(\s+)(fragmentos?)(?![\p{L}])/giu,
    (m, num, sp, word) => {
      const n = Number(num);
      if (!Number.isInteger(n) || n > 999) return m;
      converted++;
      return numberToWords(n) + sp + word;
    }
  );
  return { text: out, converted };
}

/** Converte as medidas ditadas no texto. Devolve { text, converted }. */
function convertMeasures(input) {
  const raw = typeof input === "string" ? input : "";
  if (!raw) return { text: raw, converted: 0 };
  const fragments = fragmentCountsToWords(raw);
  const result = convertMeasureSpans(fragments.text);
  return { text: result.text, converted: result.converted + fragments.converted };
}

function convertMeasureSpans(text) {
  if (!text) return { text, converted: 0 };
  const tokens = tokenize(text);
  const replacements = [];
  let i = 0;
  while (i < tokens.length) {
    // Não começa no meio de um número ("vinte e UM centímetros").
    const measure = parseMeasure(tokens, i, text);
    if (measure) {
      replacements.push(measure);
      i = measure.next;
    } else {
      i++;
    }
  }
  if (!replacements.length) return { text, converted: 0 };
  let out = "";
  let cursor = 0;
  for (const r of replacements) {
    out += text.slice(cursor, r.start) + r.text;
    cursor = r.end;
  }
  out += text.slice(cursor);
  return { text: out, converted: replacements.length };
}

module.exports = { convertMeasures, numberToWords };
