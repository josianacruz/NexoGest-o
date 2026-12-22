import { test } from "node:test";
import assert from "node:assert/strict";
import { acoesDoCliente } from "../src/lib/acoesDoCliente.ts";

const varejo = ["Clientes", "Produtos", "Vendas", "Cobrancas", "Marketing", "Financeiro", "Interesses"];
const salao = [...varejo, "Agenda", "Servicos"];

test("loja de varejo não mostra Agendar no cartão do cliente", () => {
  const a = acoesDoCliente(varejo, true);
  assert.equal(a.agendar, false);
  assert.equal(a.whatsapp, true);
  assert.equal(a.textoSalvar, "Salvar cliente");
});

test("salão continua com Agendar e Salvar e agendar", () => {
  const a = acoesDoCliente(salao, false);
  assert.equal(a.agendar, true);
  assert.equal(a.whatsapp, false);
  assert.equal(a.textoSalvar, "Salvar e agendar");
});
