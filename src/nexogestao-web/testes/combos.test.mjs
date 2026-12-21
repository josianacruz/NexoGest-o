// Combo com preço fechado: Saquinho + Jesus + Folha por R$ 15, ou com 2 Jesus por R$ 25.
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  baixasDoCombo,
  combosDisponiveis,
  erroDoCombo,
  filtrarParaVenda,
  precoSeparado,
  resumoDoCombo,
  rotuloParaVenda,
} from "../src/lib/combos.ts";

const saquinho = { id: 16, nome: "Saquinho", preco: 1.5 };
const jesus = { id: 17, nome: "Jesus", preco: 15 };
const folha = { id: 18, nome: "Folha", preco: 1.8 };
const combo1 = {
  id: 20, nome: "Combo Jesus", preco: 15, ehCombo: true,
  itensCombo: [{ produtoId: 16, nome: "Saquinho", quantidade: 1 }, { produtoId: 17, nome: "Jesus", quantidade: 1 }, { produtoId: 18, nome: "Folha", quantidade: 1 }],
};
const combo2 = {
  id: 21, nome: "Combo 2", preco: 25, ehCombo: true,
  itensCombo: [{ produtoId: 16, nome: "Saquinho", quantidade: 1 }, { produtoId: 17, nome: "Jesus", quantidade: 2 }, { produtoId: 18, nome: "Folha", quantidade: 1 }],
};

test("resumo mostra a quantidade só quando é mais de um", () => {
  assert.equal(resumoDoCombo(combo2.itensCombo), "Saquinho + 2 Jesus + Folha");
  assert.equal(resumoDoCombo([{ produtoId: 17, quantidade: 2 }], new Map([[17, "Jesus"]])), "2 Jesus");
  assert.equal(resumoDoCombo(null), "");
});

test("na venda o combo aparece com o que tem dentro e o preço fechado", () => {
  assert.equal(rotuloParaVenda(combo2), "🎁 Combo 2 (Saquinho + 2 Jesus + Folha) — R$ 25,00");
  assert.equal(rotuloParaVenda(jesus), "Jesus — R$ 15,00");
});

test("digitar Jesus acha o produto e os combos que têm Jesus, combos primeiro, sem ligar para acento", () => {
  const achados = filtrarParaVenda([saquinho, jesus, folha, combo1, combo2], "jesús").map((p) => p.id);
  assert.deepEqual(achados, [20, 21, 17]);
  assert.equal(filtrarParaVenda([saquinho, jesus], "").length, 2);
  assert.deepEqual(filtrarParaVenda([saquinho, combo1], "folha").map((p) => p.id), [20]);
});

test("2 combos baixam o dobro de cada item", () => {
  assert.deepEqual(baixasDoCombo(combo2.itensCombo, 2).map((i) => i.quantidade), [2, 4, 2]);
});

test("disponível é o item que acaba primeiro", () => {
  assert.equal(combosDisponiveis([{ quantidade: 1, estoque: 90 }, { quantidade: 2, estoque: 20 }, { quantidade: 1, estoque: 10 }]), 10);
  assert.equal(combosDisponiveis([{ quantidade: 2, estoque: 1 }]), 0);
  assert.equal(combosDisponiveis([]), 0);
});

test("confere a lista antes de salvar", () => {
  assert.equal(erroDoCombo(combo2.itensCombo), null);
  assert.match(erroDoCombo([]), /pelo menos um/);
  assert.match(erroDoCombo([{ produtoId: 17, quantidade: 0 }]), /1 a 999/);
  assert.match(erroDoCombo([{ produtoId: 17, quantidade: 1 }, { produtoId: 17, quantidade: 2 }]), /duas vezes/);
});

test("preço separado para o 'de R$ X por R$ Y' da arte", () => {
  const precos = new Map([[16, 1.5], [17, 15], [18, 1.8]]);
  assert.equal(precoSeparado(combo2.itensCombo, precos), 33.3);
  assert.equal(precoSeparado(combo1.itensCombo, precos), 18.3);
});
