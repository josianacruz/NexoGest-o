// Dividir a conta da comanda: partes iguais e por item, sempre somando o total certinho.
import { test } from "node:test";
import assert from "node:assert/strict";
import { ajustarAosItens, dividirIgual, dividirPorItem, repartirCentavos, textoDoResumo } from "../src/lib/dividirConta.ts";

const soma = (vs) => Math.round(vs.reduce((s, v) => s + v, 0) * 100) / 100;

test("partes iguais: 100 por 4 dá 25 para cada", () => {
  assert.deepEqual(dividirIgual(100, 4), [25, 25, 25, 25]);
});

test("partes iguais: centavo que não divide vai para os primeiros e a soma bate", () => {
  const partes = dividirIgual(100, 3);
  assert.deepEqual(partes, [33.34, 33.33, 33.33]);
  assert.equal(soma(partes), 100);
  assert.equal(soma(dividirIgual(87.65, 7)), 87.65);
});

test("partes iguais: número de pessoas inválido não divide", () => {
  assert.deepEqual(dividirIgual(50, 0), []);
  assert.deepEqual(dividirIgual(50, Number.NaN), []);
});

test("repartir centavos nunca perde nem inventa centavo", () => {
  for (const total of [1, 2, 99, 1001, 12345]) {
    const partes = repartirCentavos(total, [1, 2, 3, 0, 7]);
    assert.equal(partes.reduce((s, p) => s + p, 0), total);
    assert.equal(partes[3], 0);
  }
});

const itens = [
  { id: 1, nome: "Cerveja", quantidade: 10, subtotal: 100 },
  { id: 2, nome: "Azeitona", quantidade: 2, subtotal: 30 },
  { id: 3, nome: "Batata", quantidade: 1, subtotal: 25 },
];

test("por item: 5 das 10 cervejas é metade do valor da linha", () => {
  const r = dividirPorItem(itens, [
    { nome: "Josiana", itens: { 1: 5, 2: 1 } },
    { nome: "Ana", itens: { 1: 5, 2: 1, 3: 1 } },
  ]);
  assert.equal(r.pessoas[0].valor, 65);
  assert.equal(r.pessoas[1].valor, 90);
  assert.equal(r.restante, 0);
  assert.equal(r.total, 155);
  assert.deepEqual(r.pessoas[0].itens, [
    { nome: "Cerveja", quantidade: 5 },
    { nome: "Azeitona", quantidade: 1 },
  ]);
});

test("por item: o que ninguém puxou fica como restante", () => {
  const r = dividirPorItem(itens, [{ nome: "Josiana", itens: { 1: 3 } }]);
  assert.equal(r.pessoas[0].valor, 30);
  assert.equal(r.restante, 125);
  assert.equal(soma([r.pessoas[0].valor, r.restante]), r.total);
  assert.deepEqual(r.itensRestantes, [
    { nome: "Cerveja", quantidade: 7 },
    { nome: "Azeitona", quantidade: 2 },
    { nome: "Batata", quantidade: 1 },
  ]);
});

test("por item: desconto da comanda é repartido e a soma bate com o total cobrado", () => {
  const r = dividirPorItem(
    itens,
    [
      { nome: "A", itens: { 1: 3, 3: 1 } },
      { nome: "B", itens: { 1: 4, 2: 2 } },
      { nome: "C", itens: { 1: 3 } },
    ],
    10,
  );
  assert.equal(r.total, 145);
  assert.equal(soma([...r.pessoas.map((p) => p.valor), r.restante]), 145);
  assert.equal(r.restante, 0);
});

test("por item: preço quebrado em 3 pessoas não perde centavo", () => {
  const r = dividirPorItem([{ id: 9, nome: "Porção", quantidade: 3, subtotal: 10 }], [
    { nome: "A", itens: { 9: 1 } },
    { nome: "B", itens: { 9: 1 } },
    { nome: "C", itens: { 9: 1 } },
  ]);
  assert.equal(soma(r.pessoas.map((p) => p.valor)), 10);
});

test("não deixa puxar mais do que a comanda tem (item removido ou quantidade menor)", () => {
  const ajustado = ajustarAosItens(
    [
      { nome: "A", itens: { 1: 8 } },
      { nome: "B", itens: { 1: 5, 99: 2 } },
    ],
    itens,
  );
  assert.deepEqual(ajustado[0].itens, { 1: 8 });
  assert.deepEqual(ajustado[1].itens, { 1: 2 }); // só sobravam 2 cervejas, e o item 99 saiu da comanda
});

test("resumo para mandar na mesa", () => {
  const texto = textoDoResumo(
    "Comanda #12",
    [
      { nome: "Josiana", valor: 30, itens: [{ nome: "Cerveja", quantidade: 3 }] },
      { nome: "Ana", valor: 40.5 },
    ],
    80.5,
    10,
  );
  assert.equal(texto, "Comanda #12\nJosiana: R$ 30,00 (3x Cerveja)\nAna: R$ 40,50\nFalta dividir: R$ 10,00\nTotal: R$ 80,50");
});
