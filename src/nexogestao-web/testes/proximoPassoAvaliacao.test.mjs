// "Preciso ver pessoalmente": a cliente sempre recebe o próximo passo (combinar a visita, como vir, o que acontece).
import { test } from "node:test";
import assert from "node:assert/strict";
import { mensagemVerPessoalmente, passosDaVisita, textoParaCombinarVisita } from "../src/lib/proximoPassoAvaliacao.ts";

test("mensagem do WhatsApp diz o que fazer e leva o link", () => {
  const m = mensagemVerPessoalmente("Ana", "Escova e hidratação", null, "https://x/avaliacao/abc");
  assert.match(m, /Preciso ver pessoalmente/);
  assert.match(m, /qual dia e horário/);
  assert.match(m, /cabelo solto/);
  assert.ok(m.endsWith("https://x/avaliacao/abc"));
  assert.match(mensagemVerPessoalmente("Ana", "Corte", "Tem química?", "l"), /Tem química\? Me responde/);
});

test("página da cliente mostra os passos, com ou sem WhatsApp do salão", () => {
  assert.equal(passosDaVisita(true).length, 3);
  assert.match(passosDaVisita(true)[0], /WhatsApp/);
  assert.doesNotMatch(passosDaVisita(false)[0], /WhatsApp/);
  assert.match(textoParaCombinarVisita("Escova"), /Qual dia e horário/);
});
