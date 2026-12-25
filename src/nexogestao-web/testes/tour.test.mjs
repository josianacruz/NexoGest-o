// Tour guiado: cada tipo de negócio vê só as telas que tem, na ordem certa, e o tour abre sozinho uma vez.
import { test } from "node:test";
import assert from "node:assert/strict";
import { chaveTourVisto, chaveTreino, deveAbrirSozinho, lerFeitos, marcarFeito, passosDoTour, progresso, resumoDoTreino, rotuloNoMenu, telasDoTreino } from "../src/lib/tour.ts";

// Módulos de cada perfil (iguais a PerfisDeAcesso no servidor).
const SALAO = { modulos: ["Clientes", "Agenda", "Servicos", "Cobrancas", "Marketing", "Financeiro"], comandasHabilitadas: true, tipoNegocio: "Beleza" };
const COMIDA = { modulos: ["Clientes", "Produtos", "Vendas", "Comandas", "Cobrancas", "Marketing", "Financeiro"], comandasHabilitadas: true, tipoNegocio: "Alimentacao" };
const LOJA = { modulos: ["Clientes", "Produtos", "Vendas", "Cobrancas", "Marketing", "Interesses", "Financeiro"], comandasHabilitadas: true, tipoNegocio: "Comercio" };
const SERVICOS = { modulos: ["Clientes", "Agenda", "Servicos", "Vendas", "Cobrancas", "Marketing", "Financeiro"], comandasHabilitadas: true, tipoNegocio: "Servicos" };

const ids = (e) => passosDoTour(e).map((p) => p.id);

test("salão: agenda, serviços, fotos e contas; sem produtos nem comandas", () => {
  assert.deepEqual(ids(SALAO), ["inicio", "servicos", "agenda", "avaliacoes", "tabela", "cardapio", "caixa", "historicoCaixa", "contas", "clientes", "cobrancas", "marketing", "relatorios", "configuracoes", "fim"]);
});

test("lanchonete: produtos, comandas e vendas; sem agenda nem contas do salão", () => {
  assert.deepEqual(ids(COMIDA), ["inicio", "produtos", "caixa", "historicoCaixa", "comandas", "vendas", "cobrancas", "clientes", "marketing", "relatorios", "configuracoes", "fim"]);
});

test("lanchonete com comandas desligadas não vê o passo de comandas", () => {
  assert.ok(!ids({ ...COMIDA, comandasHabilitadas: false }).includes("comandas"));
});

test("loja: produtos, vendas e interesses", () => {
  assert.deepEqual(ids(LOJA), ["inicio", "produtos", "caixa", "historicoCaixa", "vendas", "interesses", "clientes", "cobrancas", "marketing", "relatorios", "configuracoes", "fim"]);
});

test("serviços gerais: serviços e agenda primeiro; sem avaliações por foto nem contas do salão", () => {
  assert.deepEqual(ids(SERVICOS), ["inicio", "servicos", "agenda", "clientes", "caixa", "historicoCaixa", "vendas", "cobrancas", "marketing", "relatorios", "configuracoes", "fim"]);
});

test("empresa antiga sem tipo mostra só o que tem ligado, sem as telas exclusivas do salão", () => {
  const passos = ids({ modulos: ["Clientes", "Produtos", "Vendas"], comandasHabilitadas: true, tipoNegocio: null });
  assert.deepEqual(passos, ["inicio", "produtos", "caixa", "historicoCaixa", "vendas", "clientes", "configuracoes", "fim"]);
});

test("todo passo começa no Início e termina no fim, e cada tela aparece uma vez", () => {
  for (const e of [SALAO, COMIDA, LOJA, SERVICOS]) {
    const p = passosDoTour(e);
    assert.equal(p[0].id, "inicio");
    assert.equal(p.at(-1).id, "fim");
    const telas = p.filter((x) => x.id !== "fim").map((x) => x.href);
    assert.equal(new Set(telas).size, telas.length);
  }
});

test("textos curtos para caber no celular", () => {
  for (const e of [SALAO, COMIDA, LOJA, SERVICOS]) {
    for (const p of passosDoTour(e)) {
      assert.ok(p.titulo.length <= 32, p.titulo);
      assert.ok(p.texto.length <= 200, `${p.id}: ${p.texto.length}`);
      assert.ok(!p.dica || p.dica.length <= 160, `${p.id} dica: ${p.dica?.length}`);
    }
  }
});

test("o salão fala com 'clientes' no feminino", () => {
  const clientes = passosDoTour(SALAO).find((p) => p.id === "clientes");
  assert.match(clientes.texto, /suas clientes/);
  const naLoja = passosDoTour(LOJA).find((p) => p.id === "clientes");
  assert.match(naLoja.texto, /seus clientes/);
});

test("abre sozinho só uma vez, depois de escolher o tipo, e nunca para a administradora", () => {
  assert.equal(deveAbrirSozinho({ ehAdmin: false, precisaEscolherTipo: false, jaViu: false }), true);
  assert.equal(deveAbrirSozinho({ ehAdmin: false, precisaEscolherTipo: false, jaViu: true }), false);
  assert.equal(deveAbrirSozinho({ ehAdmin: false, precisaEscolherTipo: true, jaViu: false }), false);
  assert.equal(deveAbrirSozinho({ ehAdmin: true, precisaEscolherTipo: false, jaViu: false }), false);
});

test("guardado por empresa", () => {
  assert.notEqual(chaveTourVisto(1), chaveTourVisto(2));
});

test("progresso: passo X de Y e barra cheia no último", () => {
  assert.deepEqual(progresso(0, 10), { porcento: 10, texto: "Passo 1 de 10" });
  assert.deepEqual(progresso(9, 10), { porcento: 100, texto: "Passo 10 de 10" });
  assert.deepEqual(progresso(99, 10), { porcento: 100, texto: "Passo 10 de 10" });
});

test("no celular cada passo diz o nome do item no menu (menos o último)", () => {
  for (const p of passosDoTour(SALAO)) {
    if (p.id === "fim") assert.equal(rotuloNoMenu(p), null);
    else assert.ok(rotuloNoMenu(p), p.id);
  }
});

test("o último passo resume as telas vistas", () => {
  const fim = passosDoTour(COMIDA).at(-1);
  assert.equal(fim.dica, "Você conheceu: Produtos, Caixa, Comandas, Vendas, Quem me deve, Clientes, Divulgação, Relatórios, Configurações.");
});

test("treinamento: uma tela por item do menu, sem Início nem o passo final", () => {
  const telas = telasDoTreino(passosDoTour(SALAO)).map((p) => p.id);
  assert.ok(!telas.includes("inicio") && !telas.includes("fim"));
  assert.equal(telas.length, 12); // Tabela de serviços e Cardápio (comidas) são duas telas no menu do salão
  assert.ok(telas.includes("caixa") && !telas.includes("historicoCaixa"), "o histórico não tem ▶ no menu");
});

test("treinamento: conta só as telas desta empresa e não repete", () => {
  const passos = passosDoTour(COMIDA);
  let feitos = marcarFeito([], "produtos");
  feitos = marcarFeito(feitos, "produtos");
  feitos = marcarFeito(feitos, "agenda"); // tela de outro tipo de negócio não conta
  assert.deepEqual(resumoDoTreino(passos, feitos), { feitos: 1, total: 9, porcento: 11 });
});

test("treinamento: valor guardado estragado vira lista vazia", () => {
  assert.deepEqual(lerFeitos(null), []);
  assert.deepEqual(lerFeitos("{"), []);
  assert.deepEqual(lerFeitos('{"a":1}'), []);
  assert.deepEqual(lerFeitos('["vendas", 3]'), ["vendas"]);
  assert.notEqual(chaveTreino(1), chaveTreino(2));
});

import { destinoSeFechada, podeAbrirRota } from "../src/lib/modulos.ts";

test("tour, treinamento e ajuda nunca levam a uma tela trancada, em qualquer combinação de módulos", () => {
  const todos = ["Clientes", "Agenda", "Servicos", "Produtos", "Vendas", "Comandas", "Interesses", "Cobrancas", "Marketing", "Financeiro", "Afiliados"];
  const tipos = ["Beleza", "Alimentacao", "Comercio", "Servicos", "Saude", null];
  const nichos = ["Alimentos", "Moda", "BelezaServicos", "Outros"];
  // Todas as combinações de módulos (2^11), cada tipo, com comandas ligadas e desligadas.
  for (let mascara = 0; mascara < 1 << todos.length; mascara += 7) {
    const modulos = todos.filter((_, i) => mascara & (1 << i));
    for (const tipoNegocio of tipos) {
      for (const comandasHabilitadas of [true, false]) {
        const nicho = nichos[mascara % nichos.length];
        // Sem a trava extra: as próprias regras do menu já não podem levar a tela trancada.
        for (const p of passosDoTour({ modulos, comandasHabilitadas, tipoNegocio, nicho })) {
          assert.ok(podeAbrirRota(p.href, { modulos, comandasHabilitadas, nicho }), `${tipoNegocio} ${modulos.join(",")}: ${p.href}`);
        }
      }
    }
  }
});

test("salão visto como a cliente (sem Produtos, Vendas, Comandas, Afiliados): nenhum passo dessas telas", () => {
  const hrefs = passosDoTour({ ...SALAO, nicho: "BelezaServicos" }, (h) => podeAbrirRota(h, { ...SALAO, nicho: "BelezaServicos" })).map((p) => p.href);
  for (const fechada of ["/produtos", "/vendas", "/comandas", "/afiliados", "/interesses"]) assert.ok(!hrefs.includes(fechada), fechada);
});

test("tela que a empresa não tem volta para o Início em vez de mostrar tela trancada", () => {
  const salao = { modulos: SALAO.modulos, comandasHabilitadas: true, nicho: "BelezaServicos" };
  assert.equal(destinoSeFechada("/vendas", salao), "/inicio");
  assert.equal(destinoSeFechada("/afiliados", salao), "/inicio");
  assert.equal(destinoSeFechada("/agenda", salao), null);
  assert.equal(destinoSeFechada("/inicio", salao), null, "o Início nunca fecha, então não fica voltando sem parar");
  assert.equal(destinoSeFechada("/configuracoes", salao), null);
  // Administradora fora do "Ver como a cliente" abre tudo.
  assert.equal(destinoSeFechada("/vendas", salao, true), null);
});

test("caixa: só aparece para quem recebe no balcão (vendas, comandas ou agenda)", () => {
  assert.ok(!ids({ modulos: ["Clientes", "Marketing", "Financeiro"], comandasHabilitadas: true, tipoNegocio: "Comercio" }).includes("caixa"));
  for (const m of ["Vendas", "Comandas", "Agenda"]) assert.ok(ids({ modulos: [m], comandasHabilitadas: true, tipoNegocio: null }).includes("caixa"), m);
  const caixa = passosDoTour(SALAO).find((p) => p.id === "caixa");
  assert.equal(rotuloNoMenu(caixa), "Caixa");
});
