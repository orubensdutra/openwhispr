const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { applyVoiceCommands } = require("../../src/helpers/voiceCommands.js");
const { FormattingRulesStore, parseRulesText } = require("../../src/helpers/formattingRules.js");

const cases = [
  [
    "Três fragmentos pardos. Apagar a última frase. Dois fragmentos pardos.",
    "Dois fragmentos pardos.",
  ],
  [
    "Fragmento de fígado medindo 2 cm. Corrigir fígado para baço.",
    "Fragmento de baço medindo 2 cm.",
  ],
  ["Fígado com esteatose. Corrigir fígado para baço.", "Baço com esteatose."],
  [
    "Mucosa gástrica com gastrite leve. Trocar leve por moderada. Conclusão: gastrite.",
    "Mucosa gástrica com gastrite moderada. Conclusão: gastrite.",
  ],
  [
    "Macroscopia: três fragmentos castanhos. Apaga a última palavra. Pardos.",
    "Macroscopia: três fragmentos pardos.",
  ],
  [
    "Pesquisa de H. pylori positiva. Substituir positiva por negativa.",
    "Pesquisa de H. pylori negativa.",
  ],
  ["Um. Dois. Apagar a frase anterior. Apagar a frase anterior. Três.", "Três."],
  [
    "Macroscopia: um fragmento. Apagar a última frase. Dois fragmentos.",
    "Macroscopia: Dois fragmentos.",
  ],
];

for (const [input, expected] of cases) {
  test(`comando: ${input}`, () => {
    assert.equal(applyVoiceCommands(input).text, expected);
  });
}

test("no meio da frase não é comando", () => {
  const text = "O paciente vai corrigir a dieta para emagrecer.";
  assert.deepEqual(applyVoiceCommands(text), { text, applied: 0 });
});

test("correção que não acha o trecho só tira o comando", () => {
  const r = applyVoiceCommands("Material: biópsia. Corrigir pele para mucosa.");
  assert.deepEqual(r, { text: "Material: biópsia.", applied: 0 });
});

test("no fluxo completo, corrige antes das medidas e das regras", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "cmd-"));
  const store = FormattingRulesStore.forUserData(dir);
  store.save({ enabled: true, rules: parseRulesText("conclusão | maiúsculo, negrito").rules });
  const r = store.format(
    "Fragmento medindo um centímetro. Corrigir um centímetro para dois centímetros. Conclusão: ok."
  );
  assert.equal(r.text, "Fragmento medindo 2,0 cm. CONCLUSÃO: ok.");
  store.save({ ...store.load(), voiceCommands: false });
  assert.match(store.format("A. Apagar a última frase. B.").text, /Apagar/);
});

test("nova linha e novo parágrafo viram quebras", () => {
  const { applyLineBreaks } = require("../../src/helpers/voiceCommands.js");
  assert.equal(
    applyLineBreaks("Três fragmentos. Nova linha. Dois blocos.").text,
    "Três fragmentos.\nDois blocos."
  );
  assert.equal(
    applyLineBreaks("fragmentos, nova linha dois blocos").text,
    "fragmentos\nDois blocos"
  );
  assert.equal(applyLineBreaks("Primeiro. Novo parágrafo. Segundo.").text, "Primeiro.\n\nSegundo.");
  assert.equal(applyLineBreaks("texto pular linha outro").text, "texto\nOutro");
  assert.equal(applyLineBreaks("a linha nova").text, "a linha nova");
});

test("nova linha dentro de tabela separa as linhas da tabela", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "nl-"));
  const store = FormattingRulesStore.forUserData(dir);
  const r = store.format(
    "Tabela. Cabeçalho: a, b. Um, dois nova linha três, quatro. Fim da tabela."
  );
  assert.equal(r.text, "A\tB\nUm\tDois\nTrês\tQuatro");
});

test("'nova linha' vira <br> no mesmo parágrafo, não parágrafo novo", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "br-"));
  const store = FormattingRulesStore.forUserData(dir);
  assert.equal(
    store.format("Três fragmentos. Nova linha. Dois blocos.").html,
    "<span>Três fragmentos.<br>Dois blocos.</span>"
  );
  store.save({
    enabled: true,
    rules: parseRulesText("macroscopia | maiúsculo, negrito, centralizado").rules,
  });
  const html = store.format("Macroscopia: três fragmentos. Nova linha. Dois blocos.").html;
  assert.match(html, /<p style="margin:0">Três fragmentos\.<br>Dois blocos\.<\/p>/);
});

test("mais de uma linha em branco seguida vira uma só", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "bl-"));
  const store = FormattingRulesStore.forUserData(dir);
  assert.equal(store.format("A.\n\n\n\nB.").text, "A.\n\nB.");
  assert.equal(store.format("A.\n\nB.").text, "A.\n\nB.");
});

test("'nova linha' no começo do ditado pula para baixo do texto que já está no laudo", () => {
  const { applyLineBreaks } = require("../../src/helpers/voiceCommands.js");
  assert.equal(applyLineBreaks("Nova linha. A pesquisa positiva.").text, "\nA pesquisa positiva.");
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "nl0-"));
  const store = FormattingRulesStore.forUserData(dir);
  assert.equal(store.format("Nova linha. A pesquisa.").html, "<span><br>A pesquisa.</span>");
});

test("variações que o ditado escreve para 'nova linha'", () => {
  const { applyLineBreaks } = require("../../src/helpers/voiceCommands.js");
  for (const variant of ["Nova-linha.", "Novalinha.", "Nova, linha.", "Nova Lima."]) {
    assert.equal(applyLineBreaks(`Normais. ${variant} A pesquisa.`).text, "Normais.\nA pesquisa.");
  }
  assert.equal(applyLineBreaks("normais… nova linha… a pesquisa").text, "normais\nA pesquisa");
  assert.equal(
    applyLineBreaks("paciente de Nova Lima com dor").text,
    "paciente de Nova Lima com dor"
  );
});

test("antes da limpeza: corrige, quebra 'nova linha' e deixa o resto para colar", () => {
  const { applyBeforeCleanup } = require("../../src/helpers/voiceCommands.js");
  assert.equal(
    applyBeforeCleanup(
      "Nova linha. Fígado normal. Corrigir fígado para baço. Nova linha. Novo parágrafo. Fim. Fim do ditado.",
      { voiceCommands: true, voiceStop: true, stopPhrase: "fim do ditado" }
    ),
    "Nova linha. Baço normal.\nNovo parágrafo. Fim."
  );
  assert.equal(
    applyBeforeCleanup("A. Nova linha. B.", { voiceCommands: false }),
    "A. Nova linha. B."
  );
});

test("o que sobra para a etapa de colar continua funcionando", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "bc-"));
  const store = FormattingRulesStore.forUserData(dir);
  const { applyBeforeCleanup } = require("../../src/helpers/voiceCommands.js");
  const before = applyBeforeCleanup("Nova linha. A. Nova linha. B. Novo parágrafo. C.");
  assert.equal(store.format(before).text, "\nA.\nB.\n\nC.");
});

test("depois da limpeza, as quebras ditadas voltam ao lugar", () => {
  const { applyBeforeCleanup, restoreLineBreaks } = require("../../src/helpers/voiceCommands.js");
  const before = applyBeforeCleanup(
    "Fígado com esteatose. Corrigir fígado parabaço. Nova linha. Nova linha. A pesquisa de HPP é positiva, uma cruz."
  );
  assert.equal(before, "Baço com esteatose.\n\nA pesquisa de HPP é positiva, uma cruz.");
  // A IA juntou as linhas e trocou palavras.
  const cleaned =
    "Baço com esteatose. A pesquisa de Helicobacter pylori (carbol fucsina) é positiva, (+/+++).";
  assert.equal(
    restoreLineBreaks(before, cleaned),
    "Baço com esteatose.\n\nA pesquisa de Helicobacter pylori (carbol fucsina) é positiva, (+/+++)."
  );
  // Quebras que a IA acrescentou por conta própria saem.
  assert.equal(
    restoreLineBreaks("A medula.\nB normal.", "A medula.\n\nB\nnormal."),
    "A medula.\nB normal."
  );
  // Começo de linha que sumiu: a quebra fica de fora, sem estragar o texto.
  assert.equal(restoreLineBreaks("Um.\nXyz abc.", "Um. Outra coisa."), "Um. Outra coisa.");
});

test("'corrigir X para Y' com 'para' grudado", () => {
  assert.equal(applyVoiceCommands("Fígado normal. Corrigir fígado parabaço.").text, "Baço normal.");
  assert.equal(
    applyVoiceCommands("Gastrite leve. Trocar leve pormoderada.").text,
    "Gastrite moderada."
  );
});
