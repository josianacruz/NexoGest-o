import { test } from "node:test";
import assert from "node:assert/strict";
import { lerValorRecebido, pareceCodigoDeBarras, soDinheiro } from "../src/lib/valorRecebido.ts";

test("vazio é o valor exato", () => {
  assert.deepEqual(lerValorRecebido("", 20.7), { tipo: "exato" });
  assert.deepEqual(lerValorRecebido("  ", 20.7), { tipo: "exato" });
  assert.deepEqual(lerValorRecebido("20,70", 20.7), { tipo: "exato" });
});

test("mais que o total dá troco", () => {
  assert.deepEqual(lerValorRecebido("50", 20.7), { tipo: "troco", recebido: 50, troco: 29.3 });
  assert.deepEqual(lerValorRecebido("25,5", 20.7), { tipo: "troco", recebido: 25.5, troco: 4.8 });
});

test("menos que o total mostra quanto falta", () => {
  assert.deepEqual(lerValorRecebido("1", 20.7), { tipo: "falta", recebido: 1, falta: 19.7 });
});

test("código de barras no lugar do dinheiro", () => {
  assert.deepEqual(lerValorRecebido("7891234567890", 20.7), { tipo: "codigo", codigo: "7891234567890" });
  assert.equal(pareceCodigoDeBarras("12345678"), true);
  assert.equal(pareceCodigoDeBarras("1234567"), false);
  assert.equal(pareceCodigoDeBarras("20,70"), false);
});

test("valor alto demais e texto que não é número", () => {
  assert.deepEqual(lerValorRecebido("150000,00", 20.7), { tipo: "alto" });
  assert.deepEqual(lerValorRecebido("1,2,3", 20.7), { tipo: "invalido" });
});

test("o campo aceita só números, vírgula e ponto", () => {
  assert.equal(soDinheiro("R$ 20,7d"), "20,7");
});
