// Menu do celular para a dona leiga: Início, até 3 telas do próprio ramo e o Mais embaixo.
import { test } from "node:test";
import assert from "node:assert/strict";
import { botoesDeBaixo, gruposVisiveis, itemAparece, GRUPOS_DO_MENU } from "../src/lib/menuDoSistema.ts";
import { podeAbrirRota } from "../src/lib/modulos.ts";
import { chaveDosPassos, mostrarComecePorAqui, passosIniciais } from "../src/lib/primeirosPassos.ts";

const SALAO = { modulos: ["Clientes", "Agenda", "Servicos", "Cobrancas", "Marketing", "Financeiro"], comandasHabilitadas: true, tipoNegocio: "Beleza", nicho: "BelezaServicos" };
const COMIDA = { modulos: ["Clientes", "Produtos", "Vendas", "Comandas", "Cobrancas", "Marketing", "Financeiro"], comandasHabilitadas: true, tipoNegocio: "Alimentacao", nicho: "Alimentos" };
const LOJA = { modulos: ["Clientes", "Produtos", "Vendas", "Cobrancas", "Marketing", "Interesses", "Financeiro"], comandasHabilitadas: true, tipoNegocio: "Comercio", nicho: "Outros" };
const DEPOSITO = { modulos: ["Clientes", "Produtos", "Vendas", "Comandas", "Cobrancas", "Marketing", "Interesses", "Financeiro", "Agenda", "Servicos", "Afiliados"], comandasHabilitadas: true, tipoNegocio: "Comercio", nicho: "Outros" };
const SERVICOS = { modulos: ["Clientes", "Agenda", "Servicos", "Vendas", "Cobrancas", "Marketing", "Financeiro"], comandasHabilitadas: true, tipoNegocio: "Servicos", nicho: "Outros" };

const rotulos = (e) => botoesDeBaixo(e).map((b) => b.rotulo);

test("salão: Início, Agenda e Contas embaixo (sem Vender de loja)", () => {
  assert.deepEqual(rotulos(SALAO), ["Início", "Agenda", "Contas"]);
});

test("lanchonete: Início, Comandas, Vender e Entregas (sem Agenda)", () => {
  assert.deepEqual(rotulos(COMIDA), ["Início", "Comandas", "Vender", "Entregas"]);
});

test("lanchonete com comandas desligadas: troca Comandas por Clientes", () => {
  assert.deepEqual(rotulos({ ...COMIDA, comandasHabilitadas: false }), ["Início", "Vender", "Clientes"]);
});

test("loja: Início, Vender e Clientes (sem Agenda nem Comandas)", () => {
  assert.deepEqual(rotulos(LOJA), ["Início", "Vender", "Clientes"]);
});

test("depósito: Comandas, Vender e Entregas; sem Cozinha nem Interesses", () => {
  assert.deepEqual(rotulos(DEPOSITO), ["Início", "Comandas", "Vender", "Entregas"]);
  const hrefs = gruposVisiveis(DEPOSITO).flatMap((g) => g.itens.map((i) => i.href));
  for (const ok of ["/inicio", "/notificacoes", "/clientes", "/caixa", "/vendas", "/comandas", "/entregas", "/cobrancas", "/produtos", "/marketing", "/relatorios", "/configuracoes"]) assert.ok(hrefs.includes(ok), ok);
  for (const nao of ["/cozinha", "/interesses", "/agenda", "/avaliacoes", "/contas", "/cardapio", "/tabela-de-servicos", "/servicos", "/afiliados"]) assert.ok(!hrefs.includes(nao), nao);
  assert.ok(gruposVisiveis(LOJA).flatMap((g) => g.itens.map((i) => i.href)).includes("/interesses"), "loja mantém Interesses");
  const comida = gruposVisiveis(COMIDA).flatMap((g) => g.itens.map((i) => i.href));
  assert.ok(comida.includes("/comandas") && comida.includes("/cozinha"), "restaurante mantém");
});

test("serviços com venda: Início, Agenda e Vender", () => {
  assert.deepEqual(rotulos(SERVICOS), ["Início", "Agenda", "Vender"]);
});

test("nenhum botão de baixo abre tela trancada para o ramo", () => {
  for (const e of [SALAO, COMIDA, LOJA, DEPOSITO, SERVICOS, { ...COMIDA, comandasHabilitadas: false }]) {
    for (const b of botoesDeBaixo(e)) {
      assert.ok(podeAbrirRota(b.href.split("?")[0], e), `${e.tipoNegocio}: ${b.href}`);
      assert.ok(gruposVisiveis(e).some((g) => g.itens.some((i) => i.href === b.ativoEm)), `${e.tipoNegocio}: ${b.href} não está no menu`);
    }
    assert.ok(botoesDeBaixo(e).length <= 4, "com o Mais, no máximo 5 botões");
  }
});

test("menu: nenhum item abre tela trancada para o ramo", () => {
  for (const e of [SALAO, COMIDA, LOJA, DEPOSITO, SERVICOS]) {
    for (const g of gruposVisiveis(e)) for (const i of g.itens) assert.ok(podeAbrirRota(i.href, e), `${e.tipoNegocio}: ${i.href}`);
  }
});

test("menu do salão não tem Produtos nem Vendas; da loja não tem Contas nem Agenda", () => {
  const hrefs = (e) => gruposVisiveis(e).flatMap((g) => g.itens.map((i) => i.href));
  assert.ok(!hrefs(SALAO).includes("/produtos") && !hrefs(SALAO).includes("/vendas"));
  assert.ok(!hrefs(LOJA).includes("/contas") && !hrefs(LOJA).includes("/agenda") && !hrefs(LOJA).includes("/cardapio"));
});

test("Marketing aparece como Divulgação, e Caixa, Contas e Cobranças têm explicação", () => {
  const todos = GRUPOS_DO_MENU.flatMap((g) => g.itens);
  assert.equal(todos.find((i) => i.href === "/marketing").rotulo, "Divulgação");
  assert.ok(!todos.some((i) => i.rotulo === "Marketing"));
  for (const href of ["/caixa", "/contas", "/cobrancas"]) assert.ok(todos.find((i) => i.href === href).dica, href);
});

test("Avisos aparece para a loja e o depósito (estoque), para o salão (agenda) e para quem tem fiado (cobranças)", () => {
  const avisos = GRUPOS_DO_MENU.flatMap((g) => g.itens).find((i) => i.href === "/notificacoes");
  for (const e of [SALAO, LOJA, COMIDA, DEPOSITO]) assert.equal(itemAparece(avisos, e), true);
  assert.equal(itemAparece(avisos, { modulos: ["Clientes", "Cobrancas"], comandasHabilitadas: true, tipoNegocio: "Comercio" }), true);
  assert.equal(itemAparece(avisos, { modulos: ["Clientes"], comandasHabilitadas: true, tipoNegocio: "Comercio" }), false);
  // O item aparece em vários ramos, então o texto não pode falar de um ramo só (a loja não pode ler "Agenda").
  assert.doesNotMatch(`${avisos.rotulo} ${avisos.dica ?? ""}`, /\b(Agendar|Agenda|Agendamentos?|estoque|comanda)\b/i);
});

test("caixa só aparece para quem recebe no balcão", () => {
  const caixa = GRUPOS_DO_MENU.flatMap((g) => g.itens).find((i) => i.href === "/caixa");
  assert.equal(itemAparece(caixa, { modulos: ["Clientes", "Cobrancas"], comandasHabilitadas: true, tipoNegocio: "Comercio" }), false);
  assert.equal(itemAparece(caixa, SALAO), true);
});

// "Comece por aqui" do Início
test("salão zerado: serviço, cliente e agendamento", () => {
  const p = passosIniciais(SALAO);
  assert.deepEqual(p.map((x) => x.id), ["servico", "cliente", "agendamento"]);
  assert.match(p[1].texto, /uma cliente/);
  assert.equal(p[2].href, null, "agendar abre o agendamento rápido no próprio Início");
});

test("loja zerada: produto, cliente e venda, sem falar de agenda", () => {
  const p = passosIniciais(LOJA);
  assert.deepEqual(p.map((x) => x.id), ["produto", "cliente", "venda"]);
  assert.doesNotMatch(p.map((x) => x.texto).join(" "), /agend|serviço|comanda/i);
});

test("lanchonete zerada: item do cardápio e venda, sem agenda", () => {
  const p = passosIniciais(COMIDA);
  assert.deepEqual(p.map((x) => x.id), ["produto", "venda"]);
  assert.doesNotMatch(p.map((x) => x.texto).join(" "), /agend|serviço/i);
});

test("todo botão do passo a passo abre tela liberada para o ramo", () => {
  for (const e of [SALAO, COMIDA, LOJA, SERVICOS]) for (const p of passosIniciais(e)) if (p.href) assert.ok(podeAbrirRota(p.href.split("?")[0], e), `${e.tipoNegocio}: ${p.href}`);
});

test("o cartão some quando todos os passos estão feitos", () => {
  const p = passosIniciais(SALAO);
  assert.equal(mostrarComecePorAqui(p, new Set()), true);
  assert.equal(mostrarComecePorAqui(p, new Set(["servico", "cliente"])), true);
  assert.equal(mostrarComecePorAqui(p, new Set(["servico", "cliente", "agendamento"])), false);
  assert.equal(mostrarComecePorAqui([], new Set()), false);
});

test("o 'já fiz tudo' é guardado por loja", () => {
  assert.notEqual(chaveDosPassos(1), chaveDosPassos(2));
});

test("entregas aparece no menu de quem tem comandas", () => {
  const hrefs = (e) => gruposVisiveis(e).flatMap((g) => g.itens.map((i) => i.href));
  assert.ok(hrefs(COMIDA).includes("/entregas"));
  assert.ok(!hrefs({ ...COMIDA, comandasHabilitadas: false }).includes("/entregas"));
  assert.ok(!hrefs(LOJA).includes("/entregas"));
});

test("cozinha: só a tela da cozinha no menu e embaixo", () => {
  const cozinha = { ...COMIDA, papel: "Cozinha" };
  assert.deepEqual(gruposVisiveis(cozinha).flatMap((g) => g.itens.map((i) => i.href)), ["/cozinha"]);
  assert.deepEqual(rotulos(cozinha), ["Cozinha"]);
});

test("caixa: vende, recebe e entregas; sem relatórios, divulgação nem configurações", () => {
  const hrefs = gruposVisiveis({ ...COMIDA, papel: "Caixa" }).flatMap((g) => g.itens.map((i) => i.href));
  for (const ok of ["/inicio", "/caixa", "/vendas", "/comandas", "/entregas", "/cobrancas", "/clientes"])
    assert.ok(hrefs.includes(ok), ok);
  for (const nao of ["/relatorios", "/marketing", "/configuracoes", "/produtos", "/cozinha"])
    assert.ok(!hrefs.includes(nao), nao);
});
