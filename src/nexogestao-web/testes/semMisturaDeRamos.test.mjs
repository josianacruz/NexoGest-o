// Trava por ramo: cada tipo de negócio só vê telas, botões e textos do próprio ramo.
import { test } from "node:test";
import assert from "node:assert/strict";
import { passosDoTour } from "../src/lib/tour.ts";
import { podeAbrirRota } from "../src/lib/modulos.ts";
import { acoesDoCliente } from "../src/lib/acoesDoCliente.ts";

const SALAO = { modulos: ["Clientes", "Agenda", "Servicos", "Cobrancas", "Marketing", "Financeiro"], comandasHabilitadas: true, tipoNegocio: "Beleza", nicho: "BelezaServicos" };
const COMIDA = { modulos: ["Clientes", "Produtos", "Vendas", "Comandas", "Cobrancas", "Marketing", "Financeiro"], comandasHabilitadas: true, tipoNegocio: "Alimentacao", nicho: "Alimentos" };
const DEPOSITO = { modulos: ["Clientes", "Produtos", "Vendas", "Comandas", "Cobrancas", "Marketing", "Interesses", "Financeiro"], comandasHabilitadas: true, tipoNegocio: "Comercio", nicho: "Outros" };
const LOJA = { modulos: ["Clientes", "Produtos", "Vendas", "Cobrancas", "Marketing", "Interesses", "Financeiro"], comandasHabilitadas: true, tipoNegocio: "Comercio", nicho: "Outros" };

const textoDoTour = (e) => passosDoTour(e).map((p) => `${p.titulo} ${p.texto} ${p.dica ?? ""}`).join("\n");

test("tutorial da loja não fala de agenda, horário, comanda nem cardápio", () => {
  assert.doesNotMatch(textoDoTour(LOJA), /agend|horári|comanda|cardápio|aniversariante|serviço/i);
});

test("tutorial da lanchonete não fala de agenda, Story nem aniversariantes", () => {
  assert.doesNotMatch(textoDoTour(COMIDA), /agend|horári|Story|aniversariante/i);
});

test("tutorial do salão não fala de comanda nem cardápio de comida", () => {
  assert.doesNotMatch(textoDoTour(SALAO), /comanda|lanche|pratos/i);
});

test("botão Agendar no cartão do cliente só existe onde tem agenda", () => {
  assert.equal(acoesDoCliente(LOJA.modulos, true).agendar, false);
  assert.equal(acoesDoCliente(COMIDA.modulos, true).agendar, false);
  assert.equal(acoesDoCliente(SALAO.modulos, true).agendar, true);
});

test("telas de outro ramo não abrem nem digitando o endereço", () => {
  for (const r of ["/agenda", "/servicos", "/contas", "/avaliacoes", "/notificacoes", "/marketing/aniversariantes", "/marketing/horario-disponivel", "/comandas", "/pedidos-online"])
    assert.equal(podeAbrirRota(r, LOJA), false, `loja abriu ${r}`);
  for (const r of ["/agenda", "/servicos", "/interesses", "/marketing/aniversariantes"]) assert.equal(podeAbrirRota(r, COMIDA), false, `lanchonete abriu ${r}`);
  for (const r of ["/comandas", "/vendas", "/interesses", "/pedidos-online"]) assert.equal(podeAbrirRota(r, SALAO), false, `salão abriu ${r}`);
  assert.equal(podeAbrirRota("/marketing/aniversariantes", SALAO), true);
  assert.equal(podeAbrirRota("/produtos", LOJA), true);
});

import { blocosDoInicio } from "../src/lib/inicioDoRamo.ts";

const ligados = (b) => Object.entries(b).filter(([, v]) => v).map(([k]) => k).sort();

test("tela inicial da loja: só Interesses, Nova venda, Divulgar e Cobranças; sem clientes nem agenda", () => {
  assert.deepEqual(ligados(blocosDoInicio(LOJA.modulos, { podeAdministrar: true })), ["cobrancas", "divulgarProduto", "interesses", "novaVenda"]);
});

test("tela inicial da lanchonete: Comandas, Entregas, Nova venda e Cobranças", () => {
  assert.deepEqual(ligados(blocosDoInicio(COMIDA.modulos, { podeAdministrar: true })), ["cobrancas", "comandas", "entregas", "novaVenda"]);
  assert.equal(blocosDoInicio(COMIDA.modulos, { comandasHabilitadas: false }).comandas, false);
  assert.equal(blocosDoInicio(COMIDA.modulos, { comandasHabilitadas: false }).entregas, false);
});

test("tela inicial do salão: agenda, novidade e a lista de clientes para agendar", () => {
  assert.deepEqual(ligados(blocosDoInicio(SALAO.modulos, { podeAdministrar: true })), ["agendaDoDia", "agendarAgora", "cobrancas", "enviarNovidade", "listaDeClientes"]);
});

test("tela inicial do depósito de bebidas: Entregas, Nova venda e Cobranças; sem Comandas nem Interesses", () => {
  assert.deepEqual(ligados(blocosDoInicio(DEPOSITO.modulos, { podeAdministrar: true, tipoNegocio: DEPOSITO.tipoNegocio })), ["cobrancas", "entregas", "novaVenda"]);
});
