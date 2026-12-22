import { test } from "node:test";
import assert from "node:assert/strict";
import * as T from "../src/lib/textosDoRamo.ts";

// Módulos reais de cada ramo (PerfisDeAcesso no servidor).
const LOJA = ["Clientes", "Produtos", "Vendas", "Cobrancas", "Marketing", "Interesses", "Financeiro"];
const SALAO = ["Clientes", "Agenda", "Servicos", "Cobrancas", "Marketing", "Financeiro"];
const COMIDA = ["Clientes", "Produtos", "Vendas", "Comandas", "Cobrancas", "Marketing", "Financeiro"];
const SERVICOS = ["Clientes", "Agenda", "Servicos", "Vendas", "Cobrancas", "Marketing", "Financeiro"];

const PALAVRAS_DE_SALAO = /agend|horári|cabelo|unha|studio|serviço|atendiment|Contas/i;
const PALAVRAS_DE_COMIDA = /comanda|cardápio|mesa|lanche|pedido pelo site/i;

function textosDe(modulos, tipo) {
  const ramo = T.ramoDaLoja(tipo, modulos);
  const ex = T.exemplosDoNome(ramo);
  return [
    ex.nome, ex.frase, T.ondeApareceONome(modulos), T.paraQueServeOWhatsApp(modulos), T.avisoWhatsAppSalvo(modulos, true), T.avisoWhatsAppSalvo(modulos, false),
    T.regraDoCaixa(modulos), T.ondeOPixAparece(modulos), T.oQueALojaUsa(modulos), T.avisoAoApagarCliente(modulos), T.exemploFraseDoProduto(ramo),
  ];
}

test("ramo vem do tipo de negócio (nome ou número); Saúde usa o salão; sem tipo, deduz pelos módulos", () => {
  assert.equal(T.ramoDaLoja("Comercio"), "Loja");
  assert.equal(T.ramoDaLoja(0), "Loja");
  assert.equal(T.ramoDaLoja("Beleza"), "Salao");
  assert.equal(T.ramoDaLoja("Saude"), "Salao");
  assert.equal(T.ramoDaLoja(1), "Alimentacao");
  assert.equal(T.ramoDaLoja(null, COMIDA), "Alimentacao");
  assert.equal(T.ramoDaLoja(null, SALAO), "Salao");
  assert.equal(T.ramoDaLoja(null, LOJA), "Loja");
});

test("loja de revenda: nenhum texto fala de salão ou de lanchonete", () => {
  for (const t of textosDe(LOJA, "Comercio")) {
    assert.doesNotMatch(t, PALAVRAS_DE_SALAO, t);
    assert.doesNotMatch(t, PALAVRAS_DE_COMIDA, t);
  }
});

test("lanchonete: nenhum texto fala de salão", () => {
  for (const t of textosDe(COMIDA, "Alimentacao")) assert.doesNotMatch(t, PALAVRAS_DE_SALAO, t);
  assert.match(T.regraDoCaixa(COMIDA), /Vendas e Comandas/);
  assert.match(T.ondeOPixAparece(COMIDA), /pedido pelo site/);
  assert.doesNotMatch(T.ondeOPixAparece(COMIDA, false), /Comandas|pedido pelo site/); // comandas desligadas
});

test("salão: nenhum texto fala de lanchonete nem de vendas de loja", () => {
  for (const t of textosDe(SALAO, "Beleza")) {
    assert.doesNotMatch(t, PALAVRAS_DE_COMIDA, t);
    assert.doesNotMatch(t, /\bVendas\b|fiado|Interesse|produtos/, t);
  }
  assert.match(T.paraQueServeOWhatsApp(SALAO), /agenda/);
  assert.match(T.regraDoCaixa(SALAO), /^Ligado: Contas pede/);
});

test("serviços gerais: agenda e vendas, sem comida", () => {
  for (const t of textosDe(SERVICOS, "Servicos")) assert.doesNotMatch(t, PALAVRAS_DE_COMIDA, t);
  assert.match(T.regraDoCaixa(SERVICOS), /Vendas e Contas/);
});

test("tipos de produto e duração só no ramo certo", () => {
  assert.deepEqual(T.nichosDoRamo("Alimentacao"), ["Alimentos"]);
  assert.ok(!T.nichosDoRamo("Loja").includes("BelezaServicos")); // duração em minutos é de serviço
  assert.ok(!T.nichosDoRamo("Salao").includes("Alimentos"));
  assert.equal(T.mostraDuracao("Loja"), false);
  assert.equal(T.mostraDuracao("Alimentacao"), false);
  assert.equal(T.mostraDuracao("Salao"), true);
});
