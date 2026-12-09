const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { splitDictatedTables, tableToHtml } = require("../../src/helpers/dictatedTables.js");
const { FormattingRulesStore, parseRulesText } = require("../../src/helpers/formattingRules.js");

test("monta tabela com cabeçalho, linhas por ponto e células por vírgula", () => {
  const seg = splitDictatedTables(
    "Microscopia: mucosa. Tabela. Cabeçalho: marcador, resultado, percentual. Receptor de estrógeno, positivo, 90%. Ki-67, vazio, 15%. HER2, negativo. Fim da tabela. Conclusão: carcinoma."
  );
  assert.equal(seg.length, 3);
  assert.deepEqual(seg[0], { type: "text", text: "Microscopia: mucosa." });
  assert.deepEqual(seg[1].header, ["Marcador", "Resultado", "Percentual"]);
  assert.deepEqual(seg[1].rows, [
    ["Receptor de estrógeno", "Positivo", "90%"],
    ["Ki-67", "", "15%"],
    ["HER2", "Negativo", ""],
  ]);
  assert.deepEqual(seg[2], { type: "text", text: "Conclusão: carcinoma." });
});

test("aceita 'nova linha' e 'próxima coluna', e não separa a vírgula decimal", () => {
  const [table] = splitDictatedTables(
    "Tabela: fragmento próxima coluna medida nova linha A, 1,0 x 0,5 cm nova linha B, 0,3 cm fim da tabela"
  );
  assert.equal(table.header, null);
  assert.deepEqual(table.rows, [
    ["Fragmento", "Medida"],
    ["A", "1,0 x 0,5 cm"],
    ["B", "0,3 cm"],
  ]);
});

test("sem 'fim da tabela' ou no meio de frase, nada muda", () => {
  assert.equal(splitDictatedTables("Tabela. A, b. Sem fim."), null);
  assert.equal(splitDictatedTables("Conforme a tabela abaixo, fim da tabela"), null);
});

test("escapa o texto das células no HTML", () => {
  const html = tableToHtml({ header: null, rows: [["<b>x</b>", ""]] });
  assert.match(html, /&lt;b&gt;x&lt;\/b&gt;/);
  assert.match(html, /&nbsp;/);
});

test("no fluxo completo: medidas, percentuais, regras e tabela", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "tab-"));
  const store = FormattingRulesStore.forUserData(dir);
  store.save({
    enabled: true,
    rules: parseRulesText("microscopia | maiúsculo, negrito, centralizado").rules,
  });
  const r = store.format(
    "Microscopia: mucosa. Tabela. Cabeçalho: marcador, percentual. Receptor de estrógeno, noventa por cento. Fim da tabela."
  );
  assert.equal(r.tables, 1);
  assert.equal(r.text, "MICROSCOPIA:\nMucosa.\nMarcador\tPercentual\nReceptor de estrógeno\t90%");
  assert.match(r.html, /<table[^>]*>.*<th[^>]*>Marcador<\/th>.*<td[^>]*>90%<\/td>/s);
  assert.match(r.html, /<b>MICROSCOPIA:<\/b>/);
  store.save({ ...store.load(), tables: false });
  assert.equal(store.format("Tabela. A, b. Fim da tabela.").tables, 0);
});
