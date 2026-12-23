import { test } from "node:test";
import assert from "node:assert/strict";
import { filtrarContas, situacaoDaConta, textoEntradas, linkBoasVindas } from "../src/lib/novosClientes.ts";

const agora = new Date("2026-12-22T12:00:00Z");
const conta = (extra) => ({ nome: "Ana", email: "a@b.com", telefone: "16 99999-1234", whatsApp: "5516999991234", ehAdministradora: false, cadastroEm: "2026-12-21T12:00:00Z", ultimoAcesso: "2026-12-22T10:00:00Z", entradas: 2, entradasUltimos7Dias: 2, lojas: [{ id: 1, nome: "Loja da Ana", ramo: "Varejo (loja)", dataCriacao: "2026-12-21T12:00:00Z" }], ...extra });

test("tira a administradora da lista", () => {
  const lista = [conta(), conta({ ehAdministradora: true })];
  assert.equal(filtrarContas(lista, "todos", agora).length, 1);
});

test("filtra sem loja e da semana", () => {
  const lista = [conta(), conta({ lojas: [] }), conta({ cadastroEm: "2026-11-01T00:00:00Z" })];
  assert.equal(filtrarContas(lista, "semLoja", agora).length, 1);
  assert.equal(filtrarContas(lista, "semana", agora).length, 2);
});

test("situação em palavras", () => {
  assert.equal(situacaoDaConta(conta({ lojas: [] }), agora).texto, "Criou a conta, mas não cadastrou a loja");
  assert.equal(situacaoDaConta(conta(), agora).tom, "ok");
  assert.equal(situacaoDaConta(conta({ ultimoAcesso: "2026-12-01T00:00:00Z" }), agora).texto, "Sumiu há mais de uma semana");
  assert.equal(situacaoDaConta(conta({ ultimoAcesso: null }), agora).texto, "Ainda não voltou");
});

test("entradas no singular e plural", () => {
  assert.equal(textoEntradas(0), "nenhuma entrada");
  assert.equal(textoEntradas(1), "1 entrada");
  assert.equal(textoEntradas(3), "3 entradas");
});

test("link de boas-vindas só com telefone", () => {
  assert.equal(linkBoasVindas(conta({ whatsApp: null })), null);
  assert.match(linkBoasVindas(conta()), /^https:\/\/wa\.me\/5516999991234\?text=.*Loja%20da%20Ana/);
});

import { filtrarAcessos, taxaDeCadastro, NOME_DO_ACESSO } from "../src/lib/novosClientes.ts";

test("acessos: filtra por tipo e esconde a administradora", () => {
  const r = (tipo, admin = false) => ({ id: 1, tipo, data: "2026-12-22T10:00:00Z", email: "a@b.com", nome: "Ana", empresaId: 1, empresaNome: "Loja", ehAdministradora: admin });
  const lista = [r("Login"), r("Login", true), r("ContaCriada"), r("LojaCadastrada")];
  assert.equal(filtrarAcessos(lista, "todos").length, 3);
  assert.equal(filtrarAcessos(lista, "Login").length, 1);
  assert.equal(filtrarAcessos(lista, "Login", true).length, 2);
  assert.equal(NOME_DO_ACESSO.LojaCadastrada, "Cadastrou a loja");
});

test("taxa de quem abriu e criou a conta", () => {
  assert.equal(taxaDeCadastro(0, 0), null);
  assert.equal(taxaDeCadastro(10, 3), 30);
  assert.equal(taxaDeCadastro(2, 5), 100);
});

test("online agora: aparece primeiro e tem filtro", () => {
  const lista = [conta({ onlineAgora: true }), conta(), conta({ onlineAgora: true, lojas: [] })];
  assert.equal(filtrarContas(lista, "online", agora).length, 2);
  assert.equal(situacaoDaConta(conta({ onlineAgora: true }), agora).texto, "● Online agora");
  assert.equal(situacaoDaConta(conta({ onlineAgora: true, lojas: [] }), agora).texto, "● Online agora");
  assert.equal(situacaoDaConta(conta(), agora).texto, "Usando");
});

import { cidadeDoAcesso, ondeFoiOAcesso } from "../src/lib/novosClientes.ts";

test("cidade do acesso vira Cidade/UF no Brasil e Cidade, País fora", () => {
  assert.equal(cidadeDoAcesso({ cidade: "Ribeirão Preto", estado: "São Paulo", pais: "Brazil" }), "Ribeirão Preto/SP");
  assert.equal(cidadeDoAcesso({ cidade: "Lisboa", estado: "Lisboa", pais: "Portugal" }), "Lisboa, Portugal");
  assert.equal(cidadeDoAcesso({ cidade: null, estado: null, pais: null }), "");
});

test("linha de onde junta cidade, aparelho e IP; suspeito aparece mesmo escondendo a administradora", () => {
  const r = { id: 1, tipo: "AparelhoNovo", data: "2026-12-22T04:00:00Z", email: "a@b.com", nome: null, empresaId: null, empresaNome: null, ehAdministradora: false, ip: "200.1.2.3", aparelho: "iPhone · Safari", cidade: "Campinas", estado: "São Paulo", pais: "Brazil" };
  assert.equal(ondeFoiOAcesso(r), "Campinas/SP · iPhone · Safari · IP 200.1.2.3");
  const suspeito = { ...r, id: 2, tipo: "AcessoSuspeito", ehAdministradora: true };
  assert.equal(filtrarAcessos([r, suspeito], "Login").length, 1);   // aparelho novo conta como entrada
  assert.equal(filtrarAcessos([r, suspeito], "AcessoSuspeito").length, 1);
});
