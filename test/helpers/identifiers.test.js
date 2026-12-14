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
    "Frasco 2449413 medindo 1,5 cm."
  );
  store.save({ ...store.load(), identifiers: false });
  assert.equal(store.format("Frasco 244-94-13.").text, "Frasco 244-94-13.");
});
