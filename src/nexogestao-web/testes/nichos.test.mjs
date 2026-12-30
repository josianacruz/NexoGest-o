// Testes automáticos do site: cada tipo de negócio só abre as próprias telas.
// Rodar: npm test (usa o test runner que já vem no Node, sem instalar nada).
import { test } from "node:test";
import assert from "node:assert/strict";
import { podeAbrirRota, moduloDaRota, ROTAS_DOS_MODULOS } from "../src/lib/modulos.ts";

// Mesmos módulos que o servidor liga em cada perfil (PerfisDeAcesso, em Shared/AdminMaster.cs).
const PERFIS = {
  Salao: ["Clientes", "Agenda", "Servicos", "Cobrancas", "Marketing", "Financeiro"],
  Loja: ["Clientes", "Produtos", "Vendas", "Cobrancas", "Marketing", "Interesses", "Financeiro"],
  Alimentacao: ["Clientes", "Produtos", "Vendas", "Comandas", "Cobrancas", "Marketing", "Financeiro"],
  ServicosGerais: ["Clientes", "Agenda", "Servicos", "Vendas", "Cobrancas", "Marketing", "Financeiro"],
};
const NICHO = { Salao: "BelezaServicos", Loja: "Outros", Alimentacao: "Alimentos", ServicosGerais: "BelezaServicos" };
const empresaDo = (perfil, extra = []) => ({ modulos: [...PERFIS[perfil], ...extra], comandasHabilitadas: true, nicho: NICHO[perfil] });

test("salão não abre telas de lanchonete nem de loja", () => {
  const salao = empresaDo("Salao");
  for (const rota of ["/comandas", "/produtos", "/vendas", "/interesses", "/marketing/cardapio", "/afiliados"]) assert.equal(podeAbrirRota(rota, salao), false, rota);
  for (const rota of ["/agenda", "/contas", "/avaliacoes", "/servicos", "/clientes", "/cobrancas", "/marketing", "/marketing/tabela-servicos", "/relatorios", "/inicio", "/configuracoes"]) assert.equal(podeAbrirRota(rota, salao), true, rota);
});

test("lanchonete não abre agenda, serviços nem avaliações", () => {
  const lanche = empresaDo("Alimentacao");
  for (const rota of ["/agenda", "/contas", "/servicos", "/avaliacoes", "/interesses", "/marketing/tabela-servicos", "/marketing/horario-disponivel"]) assert.equal(podeAbrirRota(rota, lanche), false, rota);
  for (const rota of ["/comandas", "/produtos", "/vendas", "/marketing/cardapio"]) assert.equal(podeAbrirRota(rota, lanche), true, rota);
});

test("Avisos (sininho) abre para quem tem agenda, produtos ou cobranças: avisos da agenda, de estoque e de fiado", () => {
  for (const perfil of ["Salao", "Loja", "Alimentacao", "ServicosGerais"]) assert.equal(podeAbrirRota("/notificacoes", empresaDo(perfil)), true, perfil);
  assert.equal(podeAbrirRota("/notificacoes", { modulos: ["Clientes", "Cobrancas"], comandasHabilitadas: true, nicho: "Outros" }), true);
  assert.equal(podeAbrirRota("/notificacoes", { modulos: ["Clientes"], comandasHabilitadas: true, nicho: "Outros" }), false);
});

test("loja não abre comandas, agenda nem a arte de cardápio de comida", () => {
  const loja = empresaDo("Loja");
  for (const rota of ["/comandas", "/agenda", "/servicos", "/avaliacoes", "/marketing/cardapio"]) assert.equal(podeAbrirRota(rota, loja), false, rota);
  for (const rota of ["/produtos", "/vendas", "/interesses"]) assert.equal(podeAbrirRota(rota, loja), true, rota);
});

test("salão que ligou a geladeira passa a abrir Produtos e Vendas, e só isso", () => {
  const salao = empresaDo("Salao", ["Produtos", "Vendas"]);
  assert.equal(podeAbrirRota("/produtos", salao), true);
  assert.equal(podeAbrirRota("/vendas", salao), true);
  assert.equal(podeAbrirRota("/comandas", salao), false);
  assert.equal(podeAbrirRota("/interesses", salao), false);
});

test("comandas desligadas nas Configurações fecham a tela mesmo com o módulo ligado", () => {
  assert.equal(podeAbrirRota("/comandas", { ...empresaDo("Alimentacao"), comandasHabilitadas: false }), false);
});

test("endereço mais específico vence (subtelas do Marketing)", () => {
  assert.equal(moduloDaRota("/marketing/cardapio"), "Produtos");
  assert.equal(moduloDaRota("/marketing"), "Marketing");
  assert.equal(moduloDaRota("/marketing/promocao"), "Marketing");
  assert.equal(moduloDaRota("/produtoss"), null); // não confunde prefixo parecido
  const indiceGeral = ROTAS_DOS_MODULOS.findIndex((r) => r.prefixo === "/marketing");
  for (const [i, r] of ROTAS_DOS_MODULOS.entries()) if (r.prefixo.startsWith("/marketing/")) assert.ok(i < indiceGeral, r.prefixo);
});

test("administradora máster abre todas as telas de qualquer nicho, e no Ver como a cliente vê só as da cliente", () => {
  const salao = empresaDo("Salao");
  for (const { prefixo } of ROTAS_DOS_MODULOS) assert.equal(podeAbrirRota(prefixo, { ...salao, comandasHabilitadas: false }, true), true, prefixo);
  // "Ver como a cliente" desliga o acesso total: valem as portas do salão
  assert.equal(podeAbrirRota("/comandas", salao, false), false);
});
