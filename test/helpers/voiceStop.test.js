const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { VoiceStopDetector, stripStopPhrase } = require("../../src/helpers/voiceStop.js");
const { FormattingRulesStore } = require("../../src/helpers/formattingRules.js");

test("ouve a frase mesmo dividida entre dois pedaços, e só uma vez", () => {
  const d = new VoiceStopDetector("fim do ditado");
  assert.equal(d.addPiece("Conclusão: gastrite crônica."), false);
  assert.equal(d.addPiece("Fim do"), false);
  assert.equal(d.addPiece("ditado."), true);
  assert.equal(d.addPiece("Fim do ditado."), false);
});

test("ignora acentos, maiúsculas e pontuação no meio", () => {
  assert.equal(new VoiceStopDetector("fim do ditado").addPiece("FIM, do Ditado!"), true);
  assert.equal(new VoiceStopDetector("encerrar laudo").addPiece("Encerrar o laudo"), true);
  assert.equal(new VoiceStopDetector("encerrar laudo").addPiece("Laudo em andamento"), false);
  assert.equal(new VoiceStopDetector("fim do ditado").addPiece("ditado popular"), false);
});

test("modo em tempo real usa o texto acumulado", () => {
  const d = new VoiceStopDetector("fim do ditado");
  assert.equal(d.setText("Macroscopia: um fragmento"), false);
  assert.equal(d.setText("Macroscopia: um fragmento. Fim do ditado"), true);
});

test("tira a frase do fim do texto", () => {
  assert.equal(
    stripStopPhrase("Conclusão: gastrite. Fim do ditado.", "fim do ditado"),
    "Conclusão: gastrite."
  );
  assert.equal(stripStopPhrase("carcinoma, fim do ditado", "fim do ditado"), "carcinoma");
  assert.equal(
    stripStopPhrase("o fim do ditado foi ontem. Sem mais", "fim do ditado"),
    "o fim do ditado foi ontem. Sem mais"
  );
});

test("store tira a frase só com a opção ligada", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "vs-"));
  const store = FormattingRulesStore.forUserData(dir);
  assert.equal(store.load().voiceStop, false);
  assert.equal(store.format("Laudo pronto. Fim do ditado.").text, "Laudo pronto. Fim do ditado.");
  store.save({ ...store.load(), voiceStop: true, voiceStopPhrase: "  " });
  assert.equal(store.load().voiceStopPhrase, "fim do ditado");
  assert.equal(store.format("Laudo pronto. Fim do ditado.").text, "Laudo pronto.");
});

test("frase partida entre pedaços e pequenas variações também valem", () => {
  const split = new VoiceStopDetector("fim do ditado");
  assert.equal(split.addPiece("Conclusão: gastrite."), false);
  assert.equal(split.addPiece("Fim do di"), false);
  assert.equal(split.addPiece("tado."), true);
  assert.equal(new VoiceStopDetector("fim do ditado").addPiece("Fim de ditado."), true);
  assert.equal(new VoiceStopDetector("fim do ditado").addPiece("fim do ditada"), true);
  for (const text of ["o fim do mundo", "Conclusão: gastrite crônica moderada.", "Sem atipias."]) {
    assert.equal(new VoiceStopDetector("fim do ditado").addPiece(text), false);
  }
});

test("tira do fim também a frase com variação", () => {
  assert.equal(
    stripStopPhrase("Conclusão: gastrite. Fim de ditado.", "fim do ditado"),
    "Conclusão: gastrite."
  );
  assert.equal(stripStopPhrase("Normal, sem atipias.", "fim do ditado"), "Normal, sem atipias.");
});
