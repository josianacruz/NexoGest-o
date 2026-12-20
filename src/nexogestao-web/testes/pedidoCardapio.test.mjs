// Pedido de comida e bebida pelo celular.
import { test } from "node:test";
import assert from "node:assert/strict";
import { MAXIMO_POR_ITEM, corpoDoPedido, mudarQuantidade, totalDoPedido } from "../src/lib/pedidoCardapio.ts";

test("soma e tira itens sem passar do limite nem ficar negativo", () => {
  let q = mudarQuantidade({}, 1, 1);
  q = mudarQuantidade(q, 1, 1);
  assert.deepEqual(q, { 1: 2 });
  q = mudarQuantidade(q, 1, -5);
  assert.deepEqual(q, {});
  for (let i = 0; i < 20; i++) q = mudarQuantidade(q, 2, 1);
  assert.equal(q[2], MAXIMO_POR_ITEM);
});

test("total conta unidades e valor sem erro de centavos", () => {
  const t = totalDoPedido({ 1: 2, 2: 1 }, [{ id: 1, preco: 5 }, { id: 2, preco: 21.9 }, { id: 3, preco: 99 }]);
  assert.deepEqual(t, { unidades: 3, valor: 31.9 });
});

test("corpo do pedido leva só o que tem quantidade e o celular é opcional", () => {
  const c = corpoDoPedido({ 1: 2, 9: 1 }, [{ id: 1 }, { id: 2 }], "  Maria ", " ");
  assert.deepEqual(c, { nomeCliente: "Maria", celular: null, itens: [{ produtoId: 1, quantidade: 2 }] });
});
