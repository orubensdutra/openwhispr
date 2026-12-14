const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const {
  applyFormattingRules,
  parseRulesText,
  rulesToText,
  FormattingRulesStore,
} = require("../../src/helpers/formattingRules.js");

test("aplica maiúsculas e negrito, ignorando caixa do ditado", () => {
  const rules = [{ phrase: "macroscopia:", upper: true, bold: true }];
  const r = applyFormattingRules("Macroscopia: fragmento de tecido.", rules);
  assert.equal(r.text, "MACROSCOPIA: fragmento de tecido.");
  assert.equal(r.html, "<span><b>MACROSCOPIA:</b> fragmento de tecido.</span>");
  assert.equal(r.matched, 1);
});

test("itálico em nome de espécie, várias ocorrências", () => {
  const rules = [{ phrase: "Helicobacter pylori", italic: true }];
  const r = applyFormattingRules(
    "Pesquisa de helicobacter pylori: negativa para Helicobacter  pylori.",
    rules
  );
  assert.equal(r.matched, 2);
  assert.match(r.html, /<i>helicobacter pylori<\/i>/);
  assert.match(r.html, /<i>Helicobacter {2}pylori<\/i>/);
  assert.equal(r.text, "Pesquisa de helicobacter pylori: negativa para Helicobacter  pylori.");
});

test("não casa dentro de outra palavra, com acentos", () => {
  const rules = [{ phrase: "ia", bold: true }];
  const r = applyFormattingRules("Biópsia gástrica", rules);
  assert.equal(r.html, null);
});

test("trecho mais longo ganha na sobreposição", () => {
  const rules = [
    { phrase: "diagnóstico", bold: true },
    { phrase: "diagnóstico anatomopatológico", upper: true, bold: true },
  ];
  const r = applyFormattingRules(
    "Diagnóstico anatomopatológico: gastrite. Diagnóstico final.",
    rules
  );
  assert.equal(r.text, "DIAGNÓSTICO ANATOMOPATOLÓGICO: gastrite. Diagnóstico final.");
  assert.equal(
    r.html,
    "<span><b>DIAGNÓSTICO ANATOMOPATOLÓGICO</b>: gastrite. <b>Diagnóstico</b> final.</span>"
  );
});

test("escapa HTML e converte quebras de linha", () => {
  const rules = [{ phrase: "nota", underline: true, italic: true }];
  const r = applyFormattingRules("a < b\nnota & fim", rules);
  assert.equal(r.html, "<span>a &lt; b<br><i><u>nota</u></i> &amp; fim</span>");
});

test("sem regras ou sem ocorrência: texto puro intacto", () => {
  assert.deepEqual(applyFormattingRules("abc", []), { text: "abc", html: null, matched: 0 });
  assert.equal(applyFormattingRules("abc", [{ phrase: "x", bold: true }]).html, null);
});

test("importação em lista", () => {
  const { rules, errors } = parseRulesText(
    [
      "# comentário",
      "MACROSCOPIA: | maiúsculo, negrito",
      "Helicobacter pylori | itálico",
      "Conclusão | negrito itálico",
      "sem separador",
      "algo | piscante",
      "",
    ].join("\r\n")
  );
  assert.equal(rules.length, 3);
  assert.deepEqual(rules[0], {
    phrase: "MACROSCOPIA:",
    upper: true,
    bold: true,
    italic: false,
    underline: false,
    align: "",
    body: null,
    onlyAfter: "",
    sameLine: false,
    breaksBefore: null,
    breaksAfter: null,
    titleWord: false,
  });
  assert.equal(rules[2].bold && rules[2].italic, true);
  assert.equal(errors.length, 2);
  const round = parseRulesText(rulesToText(rules));
  assert.deepEqual(round.rules, rules);
});

test("store salva, carrega e respeita desligado", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "fmt-"));
  const store = FormattingRulesStore.forUserData(dir);
  assert.deepEqual(store.load(), {
    enabled: true,
    measures: true,
    tables: true,
    voiceStop: false,
    voiceStopPhrase: "fim do ditado",
    voiceCommands: true,
    identifiers: true,
    rules: [],
  });
  store.save({ enabled: true, rules: [{ phrase: "laudo", bold: true }] });
  const fresh = FormattingRulesStore.forUserData(dir);
  assert.equal(fresh.load().rules.length, 1);
  assert.ok(fresh.format("Laudo pronto").html);
  fresh.save({ enabled: false, rules: fresh.load().rules });
  assert.equal(fresh.format("Laudo pronto").html, null);
});

const LAUDO_RULES = `informes clínicos | maiúsculo, negrito, alinhado à esquerda
macroscopia | maiúsculo, negrito, centralizado
microscopia | maiúsculo, negrito, centralizado
h. pylori | itálico
helicobacter pylori | itálico
conclusão | maiúsculo, negrito, centralizado | depois: maiúsculo, negrito, esquerda
nota | negrito, esquerda, mesma linha | depois: itálico | só depois de: conclusão
observação | negrito, esquerda, mesma linha | depois: itálico | só depois de: conclusão`;

test("laudo completo: títulos, alinhamento, texto depois e 'só depois de'", () => {
  const { rules, errors } = parseRulesText(LAUDO_RULES);
  assert.deepEqual(errors, []);
  assert.equal(rules.length, 8);
  const r = applyFormattingRules(
    "Informes clínicos: dispepsia. Macroscopia: três fragmentos. Microscopia: presença de Helicobacter pylori. Nota: fica como está. Conclusão: gastrite crônica, H. pylori positivo. Nota: correlacionar.",
    rules
  );
  assert.equal(
    r.text,
    [
      "INFORMES CLÍNICOS:",
      "Dispepsia.",
      "MACROSCOPIA:",
      "Três fragmentos.",
      "MICROSCOPIA:",
      "Presença de Helicobacter pylori. Nota: fica como está.",
      "CONCLUSÃO:",
      "GASTRITE CRÔNICA, H. PYLORI POSITIVO.",
      "Nota: Correlacionar.",
    ].join("\n")
  );
  assert.match(r.html, /<p style="text-align:center;margin:0"><b>MACROSCOPIA:<\/b><\/p>/);
  assert.match(r.html, /<p style="text-align:left;margin:0"><b>INFORMES CLÍNICOS:<\/b><\/p>/);
  assert.match(r.html, /<b><i>H\. PYLORI<\/i><\/b>/);
  assert.match(
    r.html,
    /<p style="text-align:left;margin:0"><b>Nota:<\/b> <i>Correlacionar\.<\/i><\/p>$/
  );
  // A "Nota" antes da conclusão não vira título.
  assert.match(r.html, /<i>Helicobacter pylori<\/i>\. Nota: fica como está\./);
});

test("'só depois de' sem o trecho anterior: regra não se aplica", () => {
  const { rules } = parseRulesText(LAUDO_RULES);
  const r = applyFormattingRules("Nota: amostra escassa.", rules);
  assert.equal(r.html, null);
});

test("lista de regras volta igual após exportar e importar", () => {
  const { rules } = parseRulesText(LAUDO_RULES);
  assert.deepEqual(parseRulesText(rulesToText(rules)).rules, rules);
});

test("depois de um título, texto que começa por número não ganha maiúscula", () => {
  const rules = [{ phrase: "macroscopia", upper: true, bold: true, align: "center" }];
  const r = applyFormattingRules("Macroscopia: 3 fragmentos.", rules);
  assert.equal(r.text, "MACROSCOPIA:\n3 fragmentos.");
});

test("parênteses dobrados por trecho ficam simples", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "par-"));
  const store = FormattingRulesStore.forUserData(dir);
  assert.equal(store.format("Positivo ((+/+++)) em ( (+) ).").text, "Positivo (+/+++) em (+).");
  assert.equal(store.format("Positivo (+/+++).").text, "Positivo (+/+++).");
});

test("quebras de linha antes e depois do trecho", () => {
  const { rules, errors } = parseRulesText(
    [
      "macroscopia | maiúsculo, negrito, centralizado | quebras antes: 2 | quebras depois: 2",
      "conclusão | maiúsculo, negrito | quebras antes: 2 | quebras depois: 1",
      "nota | negrito | quebras antes: 1",
    ].join("\n")
  );
  assert.deepEqual(errors, []);
  const r = applyFormattingRules(
    "Material: biópsia. Macroscopia: três fragmentos. Conclusão: gastrite. Nota: correlacionar.",
    rules
  );
  assert.equal(
    r.text,
    "Material: biópsia.\n\nMACROSCOPIA:\n\nTrês fragmentos.\n\nCONCLUSÃO:\nGastrite.\nNota: correlacionar."
  );
  assert.match(
    r.html,
    /<p style="margin:0">Material: biópsia\.<br><br><\/p><p style="text-align:center;margin:0"><b>MACROSCOPIA:<\/b>/
  );
  assert.deepEqual(parseRulesText(rulesToText(rules)).rules, rules);
});

test("título alinhado com quebras depois: 0 fica na mesma linha; padrão não muda", () => {
  const a = applyFormattingRules("Macroscopia: um fragmento.", [
    { phrase: "macroscopia", bold: true, align: "left", breaksAfter: 0 },
  ]);
  assert.equal(a.text, "Macroscopia: Um fragmento.");
  const b = applyFormattingRules("Texto. Macroscopia: um fragmento.", [
    { phrase: "macroscopia", bold: true, align: "left" },
  ]);
  assert.equal(b.text, "Texto.\nMacroscopia:\nUm fragmento.");
});

test("só quebras, sem formato, também vale como regra", () => {
  const { rules } = parseRulesText("microscopia | quebras antes: 2");
  assert.equal(rules.length, 1);
  assert.equal(applyFormattingRules("A. Microscopia: b.", rules).text, "A.\n\nMicroscopia: b.");
});

test("'com título': só vira título quando se diz 'título' antes", () => {
  const { rules, errors } = parseRulesText(
    "material | maiúsculo, negrito, esquerda | só com título\nmacroscopia | maiúsculo, negrito, centralizado"
  );
  assert.deepEqual(errors, []);
  assert.equal(rules[0].titleWord, true);
  const r = applyFormattingRules(
    "Título material: biópsia de medula óssea. O material enviado está fixado. Macroscopia: um fragmento.",
    rules
  );
  assert.equal(
    r.text,
    "MATERIAL:\nBiópsia de medula óssea. O material enviado está fixado.\nMACROSCOPIA:\nUm fragmento."
  );
  assert.equal(applyFormattingRules("Material: biópsia.", rules).text, "Material: biópsia.");
  assert.equal(applyFormattingRules("Título: Material. Pele.", rules).text, "MATERIAL.\nPele.");
  assert.deepEqual(parseRulesText(rulesToText(rules)).rules, rules);
});
