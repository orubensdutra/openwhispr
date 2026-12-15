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

test("número antes de fragmento(s) vai por extenso", () => {
  assert.equal(convertMeasures("1 fragmento").text, "um fragmento");
  assert.equal(convertMeasures("3 fragmentos.").text, "três fragmentos.");
  assert.equal(convertMeasures("21 fragmentos").text, "vinte e um fragmentos");
  assert.equal(convertMeasures("135 Fragmentos").text, "cento e trinta e cinco Fragmentos");
  assert.equal(
    convertMeasures("3 fragmentos medindo 1 por 0,1 centímetro").text,
    "três fragmentos medindo 1,0 x 0,1 cm"
  );
  assert.equal(convertMeasures("3 blocos").text, "3 blocos");
  assert.equal(convertMeasures("1,5 fragmentos").text, "1,5 fragmentos");
});

test("depois do título MACROSCOPIA, o número por extenso ganha maiúscula", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "frag-"));
  const store = FormattingRulesStore.forUserData(dir);
  store.save({
    enabled: true,
    rules: [{ phrase: "macroscopia", upper: true, bold: true, align: "center" }],
  });
  assert.equal(store.format("Macroscopia: 3 fragmentos.").text, "MACROSCOPIA:\nTrês fragmentos.");
});

test("percentual por extenso vira número com %", () => {
  assert.equal(convertMeasures("noventa por cento").text, "90%");
  assert.equal(convertMeasures("Ki-67 quinze por cento.").text, "Ki-67 15%.");
  assert.equal(convertMeasures("dois vírgula cinco por cento").text, "2,5%");
  assert.equal(convertMeasures("cem por cento").text, "100%");
});

test("pesos também saem com uma casa decimal", () => {
  assert.equal(convertMeasures("Peso de trinta e dois gramas.").text, "Peso de 32,0 g.");
  assert.equal(convertMeasures("pesando 12 g e 3 kg").text, "pesando 12,0 g e 3,0 kg");
  assert.equal(convertMeasures("duzentos miligramas").text, "200,0 mg");
  assert.equal(convertMeasures("peso 0,5 g").text, "peso 0,5 g");
});
