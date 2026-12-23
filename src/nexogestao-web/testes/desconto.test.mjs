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

test("valor final: o sistema calcula o desconto sozinho", async () => {
  const { descontoPorValorFinal } = await import("../src/lib/desconto.ts");
  assert.deepEqual(descontoPorValorFinal(30, 25), { desconto: 5, erro: null });
  assert.deepEqual(descontoPorValorFinal(29.9, 25.5), { desconto: 4.4, erro: null });
  assert.deepEqual(descontoPorValorFinal(30, 30), { desconto: 0, erro: null }); // igual ao total: sem desconto
  assert.deepEqual(descontoPorValorFinal(30, null), { desconto: 0, erro: null }); // campo vazio
  const maior = descontoPorValorFinal(30, 35);
  assert.equal(maior.desconto, 0); // nunca desconto negativo
  assert.match(maior.erro ?? "", /não pode ser maior que o total/);
});

test("desconto no total pelos três jeitos (R$, % e valor final)", async () => {
  const { calcularDescontoNoTotal } = await import("../src/lib/desconto.ts");
  assert.deepEqual(calcularDescontoNoTotal(80, "10", "R$"), { desconto: 10, erro: null });
  assert.deepEqual(calcularDescontoNoTotal(80, "10", "%"), { desconto: 8, erro: null });
  assert.deepEqual(calcularDescontoNoTotal(80, "70,00", "final"), { desconto: 10, erro: null });
  assert.equal(calcularDescontoNoTotal(80, "90", "final").desconto, 0);
  assert.ok(calcularDescontoNoTotal(80, "90", "final").erro);
  assert.deepEqual(calcularDescontoNoTotal(80, "", "final"), { desconto: 0, erro: null });
});
