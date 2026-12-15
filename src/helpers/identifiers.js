// Versão personalizada: números de frasco e identificadores "corridos".
//
// O ditado separa números longos em grupos; aqui eles voltam a ficar juntos:
//   "244-94-13" → "2449413"    "244.14.13" → "2441413"
//   "RL-14-13"  → "RL1413"     "244 94 13" → "2449413"
//
// Para não estragar o resto do laudo:
// - vírgula nunca junta nada ("0,5 cm", "1,0 x 0,1 cm" ficam);
// - dois grupos só juntam se somarem 5 dígitos ou mais e o separador for traço
//   ou ponto ("1.5 cm" e "1.500" ficam; "244-9413" junta);
// - grupos separados só por espaço precisam ser 3 ou mais, com 5 dígitos ou mais;
// - com letras na frente, precisam vir pelo menos 2 grupos de números
//   ("Ki-67", "HER-2" e "CD-20" ficam; "RL-14-13" junta);
// - barra não é separador, então datas como "12/03/2025" ficam.

const ID_RE =
  /(?<![\p{L}\p{N}.,\-/])(?<prefix>\p{Lu}{1,4}[-.]?)?(?<groups>\d+(?:(?:-|\.| )\d+)+)(?![\p{L}\p{N}/]|[.,-]\d)/gu;

function shouldJoin(prefix, groupsText) {
  const groups = groupsText.split(/[-. ]/);
  const seps = groupsText.match(/[-. ]/g) || [];
  const onlySpaces = seps.every((s) => s === " ");
  const digits = groups.join("").length;
  if (prefix) return groups.length >= 2 && (!onlySpaces || groups.length >= 3);
  // Só espaços: 3 grupos ou mais e 5 dígitos ou mais ("Lâminas 1 2 3" fica).
  if (onlySpaces) return groups.length >= 3 && digits >= 5;
  if (groups.length >= 3) return true;
  // Dois grupos: só com traço ou ponto, e somando 5 dígitos ou mais.
  return digits >= 5;
}

/** Junta os números de identificação ditados em grupos. Devolve { text, joined }. */
function joinIdentifiers(input) {
  const text = typeof input === "string" ? input : "";
  if (!text) return { text, joined: 0 };
  let joined = 0;
  const out = text.replace(ID_RE, (match, _p, _g, _offset, _whole, named) => {
    const prefix = named.prefix ? named.prefix.replace(/[-.]$/, "") : "";
    if (!shouldJoin(named.prefix || "", named.groups)) return match;
    joined++;
    return prefix + named.groups.replace(/[-. ]/g, "");
  });
  return { text: out, joined };
}

// "Frasco 2449413, pele" → "Frasco 2449413: pele". Depois do número do frasco
// vem sempre dois-pontos: vírgula, ponto ou nada viram ":".
const FRASCO_RE =
  /(?<![\p{L}\p{N}])(?<word>frascos?)(?<sep>\s+(?:n[º°o]\.?\s*)?)(?<id>\p{Lu}{0,4}[-.]?\d+(?:[-. ]\d+)*)(?![\p{L}\p{N}])[ \t]*(?:[,.;:]+|(?=\s|$))[ \t]*/giu;

function fixFrascoColon(input) {
  const text = typeof input === "string" ? input : "";
  if (!text) return { text, fixed: 0 };
  let fixed = 0;
  const out = text.replace(FRASCO_RE, (match, ...args) => {
    const named = args[args.length - 1];
    const offset = args[args.length - 3];
    const end = offset + match.length;
    fixed++;
    const rest = text.slice(end);
    // Quebra de linha logo depois: os dois-pontos ficam colados ao número.
    const spacer = rest === "" || /^[\r\n]/.test(rest) ? "" : " ";
    // Logo depois de "Frasco", o número sempre fica corrido, de qualquer tamanho.
    const id = named.id.replace(/[-. ]/g, "");
    return `${named.word}${named.sep}${id}:${spacer}`;
  });
  // Depois dos dois-pontos o texto continua a frase: "Frasco 1. Pele" → "Frasco
  // 1: pele" (siglas como "HE" ficam).
  const continued = out.replace(
    /(?<![\p{L}\p{N}])([Ff][Rr][Aa][Ss][Cc][Oo][Ss]?\s+(?:[Nn][º°oO]\.?\s*)?\p{Lu}{0,4}\d+: )(\p{Lu})(?=\p{Ll})/gu,
    (_m, head, ch) => head + ch.toLocaleLowerCase("pt-BR")
  );
  return { text: continued, fixed };
}

module.exports = { joinIdentifiers, fixFrascoColon };
