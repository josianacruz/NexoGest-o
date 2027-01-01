import { test } from "node:test";
import assert from "node:assert/strict";
import { corpoDoPedido, modosAceitos, mudarQuantidade, oQueFalta, porCategoria, totalDoPedido, linkDoCardapio, MAXIMO_POR_ITEM } from "../src/lib/pedidoOnline.ts";

const itens = [
  { id: 1, nome: "X-bacon", preco: 21.9, categoria: "Lanches", fotoUrl: null },
  { id: 2, nome: "Refri", preco: 6, categoria: "Bebidas", fotoUrl: null },
  { id: 3, nome: "Água", preco: 3, categoria: null, fotoUrl: null },
];
const cliente = { nome: " Maria ", celular: "", modo: "NoLocal", mesa: " 4 ", cep: "14000-000", endereco: "Rua A", numero: "10", bairro: "Centro", cidadeUf: "Ribeirão Preto/SP", observacao: "", pagarPorPix: true };

test("quantidade não passa do máximo nem fica negativa", () => {
  let q = {};
  q = mudarQuantidade(q, 1, -1);
  assert.deepEqual(q, {});
  for (let i = 0; i < 30; i++) q = mudarQuantidade(q, 1, 1);
  assert.equal(q[1], MAXIMO_POR_ITEM);
});

test("total soma e arredonda os centavos", () => {
  assert.deepEqual(totalDoPedido({ 1: 2, 2: 1 }, itens), { unidades: 3, valor: 49.8 });
});

test("corpo só manda mesa para comer aqui e endereço para entrega", () => {
  const c = corpoDoPedido({ 1: 1, 3: 0 }, itens, cliente);
  assert.equal(c.nomeCliente, "Maria");
  assert.equal(c.mesa, "4");
  assert.equal(c.endereco, null);
  assert.equal(c.celular, null);
  assert.deepEqual(c.itens, [{ produtoId: 1, quantidade: 1, gelada: null }]);
  const e = corpoDoPedido({ 2: 1 }, itens, { ...cliente, modo: "Entrega" });
  assert.equal(e.mesa, null);
  assert.equal(e.endereco, "Rua A, 10 - Centro, Ribeirão Preto/SP - CEP 14000-000");
});

test("avisa o que falta antes de mandar", () => {
  assert.match(oQueFalta(cliente, 0), /pelo menos um/);
  assert.match(oQueFalta({ ...cliente, nome: " " }, 1), /nome/);
  assert.match(oQueFalta({ ...cliente, modo: null }, 1), /como quer receber/);
  assert.match(oQueFalta({ ...cliente, modo: "Entrega", endereco: "" }, 1), /endereço/);
  assert.match(oQueFalta({ ...cliente, modo: "Entrega", numero: "" }, 1), /número da casa/);
  assert.match(oQueFalta({ ...cliente, modo: "Entrega", bairro: "" }, 1), /bairro/);
  assert.match(oQueFalta({ ...cliente, modo: "Entrega" }, 1), /celular/);
  assert.equal(oQueFalta(cliente, 1), null);
});

test("modos e categorias na ordem certa", () => {
  assert.deepEqual(modosAceitos({ noLocal: false, retirar: true, entrega: true }), ["Retirar", "Entrega"]);
  assert.deepEqual(porCategoria(itens).map(([g, l]) => [g, l.length]), [["Lanches", 1], ["Bebidas", 1], ["Outros", 1]]);
  assert.equal(linkDoCardapio("https://site.app", 7), "https://site.app/pedir/7");
});

test("total usa a conta de preço por quantidade que a tela passar", () => {
  const comFaixa = [{ id: 1, preco: 15, faixas: [{ quantidade: 2, preco: 25 }] }];
  const conta = (i, q) => Math.floor(q / 2) * 25 + (q % 2) * i.preco;
  assert.deepEqual(totalDoPedido({ 1: 3 }, comFaixa, conta), { unidades: 3, valor: 40 });
  assert.deepEqual(totalDoPedido({ 1: 3 }, comFaixa), { unidades: 3, valor: 45 });
});

test("pedido já mandado no WhatsApp: a marca muda se o cliente mudar o pedido", async () => {
  const { marcaDoPedidoEnviado, chaveDoWhatsEnviado } = await import("../src/lib/pedidoOnline.ts");
  const p = { modo: "Retirar", total: 259.8, pagarPorPix: false, itens: [{ nome: "Combo whisky", quantidade: 2 }] };
  assert.equal(marcaDoPedidoEnviado(p), marcaDoPedidoEnviado({ ...p, itens: [{ nome: "Combo whisky", quantidade: 2 }] }));
  assert.notEqual(marcaDoPedidoEnviado(p), marcaDoPedidoEnviado({ ...p, itens: [{ nome: "Combo whisky", quantidade: 3 }], total: 389.7 }));
  assert.notEqual(marcaDoPedidoEnviado(p), marcaDoPedidoEnviado({ ...p, modo: "Entrega" }));
  assert.notEqual(marcaDoPedidoEnviado(p), marcaDoPedidoEnviado({ ...p, pagarPorPix: true }));
  assert.notEqual(chaveDoWhatsEnviado("abc"), "nexo_pedido_whats_abc");
});
