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

// App Entrega: Comercio com Comandas e sem Vendas (só a parte de entrega, sem caixa).
test("app entrega aparece como App Entrega, com Comandas, Entregas e Clientes embaixo", async () => {
  const { botoesDeBaixo } = await import("../src/lib/menuDoSistema.ts");
  const { perfilDoParametro } = await import("../src/lib/landing.ts");
  const modulos = ["Clientes", "Produtos", "Comandas", "Marketing"];
  assert.equal(tipoDaEmpresa("Comercio", modulos)?.perfil, "Entrega");
  assert.deepEqual(
    botoesDeBaixo({ modulos, comandasHabilitadas: true, tipoNegocio: "Comercio", nicho: "Outros" }).map((b) => b.rotulo),
    ["Início", "Comandas", "Entregas", "Clientes"],
  );
  assert.equal(perfilDoParametro("app-entrega"), "Entrega");
  assert.equal(perfilDoParametro("Depósito"), "Deposito");
});
