// Desconto na venda: preço combinado por item e desconto no total.
import { test } from "node:test";
import assert from "node:assert/strict";
import { conferirPrecoCombinado, descontoEmReais, lerValor } from "../src/lib/desconto.ts";

test("lê valor com vírgula, ponto e R$", () => {
  assert.equal(lerValor("12,50"), 12.5);
  assert.equal(lerValor("R$ 12.5"), 12.5);
  assert.equal(lerValor(""), null);
  assert.equal(lerValor("abc"), null);
});

test("desconto em reais ou porcentagem, sem passar do subtotal", () => {
  assert.equal(descontoEmReais(30, 5, "R$"), 5);
  assert.equal(descontoEmReais(30, 10, "%"), 3);
  assert.equal(descontoEmReais(30, 50, "R$"), 30);
  assert.equal(descontoEmReais(30, 150, "%"), 30);
  assert.equal(descontoEmReais(30, null, "R$"), 0);
});

test("preço combinado só pode baixar o preço", () => {
  assert.equal(conferirPrecoCombinado(12.5, 15, 1).valido, true);
  assert.equal(conferirPrecoCombinado(12.5, 25, 2).valido, true); // 2 x 12,50 = 25: igual, vale
  assert.equal(conferirPrecoCombinado(13, 25, 2).valido, false);
  assert.equal(conferirPrecoCombinado(null, 15, 1).valido, false);
});
