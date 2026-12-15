const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { joinIdentifiers } = require("../../src/helpers/identifiers.js");
const { FormattingRulesStore } = require("../../src/helpers/formattingRules.js");

const joins = [
  ["Frasco 244-94-13.", "Frasco 2449413."],
  ["RL-14-13", "RL1413"],
  ["Frasco 244.14.13, pele.", "Frasco 2441413, pele."],
  ["244 94 13", "2449413"],
  ["2 4 4 9 4 1 3", "2449413"],
  ["244-9413", "2449413"],
  ["AP-25-1234", "AP251234"],
  ["2449413", "2449413"],
];
for (const [input, expected] of joins) {
  test(`junta: ${input}`, () => assert.equal(joinIdentifiers(input).text, expected));
}

const keeps = [
  "Ki-67, 15%",
  "HER-2 negativo",
  "CD-20 positivo",
  "1.5 cm",
  "1.500 g",
  "0,5 cm",
  "1,0 x 0,1 cm",
  "12/03/2025",
  "3 fragmentos e 2 blocos",
  "Lâminas 1 2 3",
  "medindo 3,5 x 2,0 x 1,0 cm",
];
for (const input of keeps) {
  test(`mantém: ${input}`, () => assert.equal(joinIdentifiers(input).text, input));
}

test("no fluxo completo, junta antes das medidas e respeita desligado", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "id-"));
  const store = FormattingRulesStore.forUserData(dir);
  assert.equal(
    store.format("Frasco 244-94-13 medindo 1.5 cm.").text,
    "Frasco 2449413: medindo 1,5 cm."
  );
  store.save({ ...store.load(), identifiers: false });
  assert.equal(store.format("Frasco 244-94-13.").text, "Frasco 244-94-13.");
});

test("depois do número do frasco vem sempre dois-pontos", () => {
  const { fixFrascoColon } = require("../../src/helpers/identifiers.js");
  const cases = [
    ["Frasco 2449413, pele.", "Frasco 2449413: pele."],
    ["Frasco 2449413. Pele.", "Frasco 2449413: pele."],
    ["Frasco 2449413. HE positivo", "Frasco 2449413: HE positivo"],
    ["Frasco RL1413 pele", "Frasco RL1413: pele"],
    ["frasco 2449413: pele", "frasco 2449413: pele"],
    ["Frasco nº 2449413, pele", "Frasco nº 2449413: pele"],
    ["Os frascos foram recebidos.", "Os frascos foram recebidos."],
    // Qualquer quantidade de algarismos, com ou sem letras na frente.
    ["Frasco 1, pele", "Frasco 1: pele"],
    ["Frasco 12. Pele", "Frasco 12: pele"],
    ["Frasco 123456789012, pele", "Frasco 123456789012: pele"],
    ["Frasco RL2449413 pele", "Frasco RL2449413: pele"],
    ["Frasco 12-34, pele", "Frasco 1234: pele"],
    ["Frasco 1.2, pele", "Frasco 12: pele"],
    ["Frasco RL-1-2 pele", "Frasco RL12: pele"],
    ["Frasco 24 49 4, pele", "Frasco 24494: pele"],
  ];
  for (const [input, expected] of cases) assert.equal(fixFrascoColon(input).text, expected);
});

test("no fluxo completo: frasco corrido com dois-pontos e medidas com decimal", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "fr-"));
  const store = FormattingRulesStore.forUserData(dir);
  assert.equal(
    store.format("Frasco 244-94-13, pele medindo 2 por 1 centímetro e pesando 32 g.").text,
    "Frasco 2449413: pele medindo 2,0 x 1,0 cm e pesando 32,0 g."
  );
});
