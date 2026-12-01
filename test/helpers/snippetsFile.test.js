const test = require("node:test");
const assert = require("node:assert/strict");
const { serializeSnippets, parseSnippetsFile } = require("../../src/helpers/snippetsFile.js");

test("exporta e importa de volta os mesmos trechos", () => {
  const snippets = [
    { trigger: "gastrite padrão", replacement: "Gastrite crônica moderada, H. pylori positivo." },
    { trigger: "assinatura", replacement: "Dra. Fulana\nCRM 0000" },
  ];
  const parsed = parseSnippetsFile(serializeSnippets(snippets));
  assert.equal(parsed.error, null);
  assert.deepEqual(parsed.snippets, snippets);
});

test("aceita lista simples, ignora incompletos e repetidos", () => {
  const text = JSON.stringify([
    { trigger: "a", replacement: "1" },
    { trigger: "", replacement: "x" },
    { trigger: "b" },
    { trigger: "A", replacement: "2" },
  ]);
  const parsed = parseSnippetsFile("﻿" + text);
  assert.deepEqual(parsed.snippets, [{ trigger: "A", replacement: "2" }]);
  assert.equal(parsed.skipped, 2);
});

test("arquivo inválido dá erro sem trechos", () => {
  assert.ok(parseSnippetsFile("não é json").error);
  assert.ok(parseSnippetsFile('{"outra": 1}').error);
});

test("junta trechos: novos, atualizados e iguais", async () => {
  const { mergeSnippets } = await import("../../src/utils/snippetsMerge.ts");
  const r = mergeSnippets(
    [
      { trigger: "Assinatura", replacement: "velha" },
      { trigger: "igual", replacement: "x" },
    ],
    [
      { trigger: "assinatura", replacement: "nova" },
      { trigger: "igual", replacement: "x" },
      { trigger: "novo", replacement: "y" },
    ]
  );
  assert.deepEqual(r.snippets, [
    { trigger: "Assinatura", replacement: "nova" },
    { trigger: "igual", replacement: "x" },
    { trigger: "novo", replacement: "y" },
  ]);
  assert.deepEqual([r.added, r.updated, r.unchanged], [1, 1, 1]);
});
