// Registrar pagamento de fiado: sem valor, zero ou acima da dívida mostra aviso; valor certo passa.
import { test } from "node:test";
import assert from "node:assert/strict";
import { conferirPagamentoFiado } from "../src/lib/pagamentoFiado.ts";

test("campo vazio pede o valor", () => {
  assert.deepEqual(conferirPagamentoFiado("", 25), { ok: false, erro: "Coloque o valor que a cliente pagou." });
  assert.deepEqual(conferirPagamentoFiado("   ", 25), { ok: false, erro: "Coloque o valor que a cliente pagou." });
  assert.deepEqual(conferirPagamentoFiado(undefined, 25), { ok: false, erro: "Coloque o valor que a cliente pagou." });
});

test("zero ou negativo não passa", () => {
  assert.equal(conferirPagamentoFiado("0", 25).ok, false);
  assert.equal(conferirPagamentoFiado("0,00", 25).ok, false);
  assert.equal(conferirPagamentoFiado("-5", 25).ok, false);
});

test("valor acima do que a cliente deve não passa", () => {
  const r = conferirPagamentoFiado("30", 25);
  assert.equal(r.ok, false);
  assert.match(r.erro, /passa do que ela deve/);
  assert.match(r.erro, /25,00/);
});

test("valor certo passa, com vírgula ou ponto", () => {
  assert.deepEqual(conferirPagamentoFiado("25", 25), { ok: true, valor: 25 });
  assert.deepEqual(conferirPagamentoFiado("10,50", 25), { ok: true, valor: 10.5 });
  assert.deepEqual(conferirPagamentoFiado("10.5", 25), { ok: true, valor: 10.5 });
  // centavos de arredondamento não travam quem paga tudo
  assert.deepEqual(conferirPagamentoFiado("0.3", 0.1 + 0.2), { ok: true, valor: 0.3 });
});

test("texto que não é número avisa", () => {
  assert.equal(conferirPagamentoFiado("abc", 25).ok, false);
});
