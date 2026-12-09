const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { convertMeasures } = require("../../src/helpers/measures.js");
const { FormattingRulesStore } = require("../../src/helpers/formattingRules.js");

const cases = [
  ["Um por zero vírgula um centímetro.", "1,0 x 0,1 cm."],
  [
    "Fragmento medindo três vírgula cinco por dois por um centímetro, pardo.",
    "Fragmento medindo 3,5 x 2,0 x 1,0 cm, pardo.",
  ],
  ["medindo 1 por 0,1 centímetro", "medindo 1,0 x 0,1 cm"],
  ["zero vírgula três centímetros", "0,3 cm"],
  ["doze milímetros", "12,0 mm"],
  ["vinte e cinco micrômetros", "25,0 µm"],
  ["dois vírgula vinte e cinco por um e meio centímetros", "2,25 x 1,5 cm"],
  ["zero vírgula zero cinco mm", "0,05 mm"],
  ["cento e vinte milímetros", "120,0 mm"],
  ["zero ponto cinco centimetro", "0,5 cm"],
  ["1.5 cm", "1,5 cm"],
  ["um centímetro por dois milímetros", "1,0 cm x 2,0 mm"],
  ["Três fragmentos medindo 1,2 x 0,8 x 0,3 cm.", "Três fragmentos medindo 1,2 x 0,8 x 0,3 cm."],
];

for (const [input, expected] of cases) {
  test(`converte: ${input}`, () => {
    assert.equal(convertMeasures(input).text, expected);
  });
}

test("sem unidade no fim, nada muda", () => {
  const text = "Um fragmento e dois cortes, três blocos.";
  assert.deepEqual(convertMeasures(text), { text, converted: 0 });
});

test("store converte medidas antes das regras e respeita desligado", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "med-"));
  const store = FormattingRulesStore.forUserData(dir);
  store.save({
    enabled: true,
    rules: [{ phrase: "macroscopia", upper: true, bold: true, align: "center" }],
  });
  const r = store.format("Macroscopia: um por zero vírgula um centímetro.");
  assert.equal(r.text, "MACROSCOPIA:\n1,0 x 0,1 cm.");
  assert.equal(r.measures, 1);
  store.save({ ...store.load(), measures: false });
  assert.equal(store.format("um centímetro").text, "um centímetro");
  store.save({ enabled: false, rules: [] });
  assert.equal(store.format("um centímetro").text, "1,0 cm");
});
