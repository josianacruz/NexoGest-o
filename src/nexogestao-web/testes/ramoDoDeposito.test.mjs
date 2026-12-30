import { test } from "node:test";
import assert from "node:assert/strict";
import { tipoDaEmpresa } from "../src/lib/tiposDeNegocio.ts";

// Loja e Depósito são os dois "Comercio" no servidor: o que separa é o módulo Comandas (entregas).
test("depósito aparece como depósito na troca de ramo, e não como loja", () => {
  assert.equal(tipoDaEmpresa(0, ["Produtos", "Vendas", "Comandas"])?.perfil, "Deposito");
  assert.equal(tipoDaEmpresa("Comercio", ["Produtos", "Vendas", "Comandas"])?.perfil, "Deposito");
  assert.equal(tipoDaEmpresa(0, ["Produtos", "Vendas"])?.perfil, "Loja");
  assert.equal(tipoDaEmpresa(1, ["Comandas"])?.perfil, "Alimentacao");
  assert.equal(tipoDaEmpresa(2)?.perfil, "Salao");
});
