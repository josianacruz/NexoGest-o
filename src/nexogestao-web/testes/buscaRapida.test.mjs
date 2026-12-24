// Busca enquanto digita (comanda, venda, produtos, clientes): a lista já mostra o que combina a cada tecla.
import { test } from "node:test";
import assert from "node:assert/strict";
import { combina, filtrarPorTexto, linhasDeProduto, semAcento, sugerirProdutos } from "../src/lib/buscaRapida.ts";

const produtos = [
  { id: 1, nome: "Kit Jesus", preco: 15, codigoBarras: null, ehCombo: true, itensCombo: [{ nome: "Jesus" }, { nome: "Saquinho" }] },
  { id: 2, nome: "Mini Jesus", preco: 12.5, codigoBarras: "LOJA-02" },
  { id: 3, nome: "Lanche tudo", preco: 10, codigoBarras: "1348" },
  { id: 4, nome: "Coração de chocolate", preco: 7, codigoBarras: "7894900011517" },
  { id: 5, nome: "Ketchup", preco: 3, codigoBarras: null },
];

test("uma letra já mostra opções e o que começa com ela vem primeiro", () => {
  const nomes = sugerirProdutos(produtos, "k").map((p) => p.nome);
  assert.deepEqual(nomes, ["Ketchup", "Kit Jesus"]);
});

test("sem ligar para acento e maiúscula", () => {
  assert.deepEqual(sugerirProdutos(produtos, "CORACAO").map((p) => p.id), [4]);
  assert.equal(semAcento("  Coração   De "), "coracao de");
});

test("número acha pelo código de barras, inteiro ou pedaço", () => {
  assert.deepEqual(sugerirProdutos(produtos, "1348").map((p) => p.id), [3]);
  assert.deepEqual(sugerirProdutos(produtos, "13").map((p) => p.id)[0], 3);
  assert.deepEqual(sugerirProdutos(produtos, "78949").map((p) => p.id), [4]);
});

test("várias palavras: cada uma tem que aparecer", () => {
  assert.deepEqual(sugerirProdutos(produtos, "kit je").map((p) => p.id), [1]);
  assert.deepEqual(sugerirProdutos(produtos, "mini kit"), []);
});

test("acha o combo pelo nome de um item de dentro", () => {
  assert.ok(sugerirProdutos(produtos, "saqui").some((p) => p.id === 1));
});

test("código exato vem antes de nome parecido", () => {
  const lista = [{ id: 9, nome: "1348 especial", preco: 1 }, ...produtos];
  assert.equal(sugerirProdutos(lista, "1348")[0].id, 3);
});

test("texto vazio não mostra lista e o limite corta", () => {
  assert.deepEqual(sugerirProdutos(produtos, "   "), []);
  assert.equal(sugerirProdutos(produtos, "e", 2).length, 2);
});

test("linha da lista tem nome, 🎁 no combo e preço", () => {
  assert.deepEqual(linhasDeProduto(produtos, "kit"), [{ id: 1, titulo: "🎁 Kit Jesus", detalhe: "R$ 15,00" }]);
});

test("telefone acha pelos números mesmo com parênteses e traço", () => {
  assert.ok(combina("1699", ["Maria", "(16) 99123-4567"]));
  assert.ok(combina("(16) 99123", ["Maria", "16991234567"]));
  assert.ok(!combina("1688", ["Maria", "(16) 99123-4567"]));
});

test("filtro de lista: vazio devolve tudo, com texto filtra", () => {
  const clientes = [{ nome: "José" }, { nome: "Ana" }];
  assert.equal(filtrarPorTexto(clientes, "", (c) => [c.nome]).length, 2);
  assert.deepEqual(filtrarPorTexto(clientes, "jose", (c) => [c.nome]), [{ nome: "José" }]);
});

test("/ em qualquer busca mostra tudo e /termo filtra ao vivo", () => {
  assert.ok(combina("/", ["Maria"]));
  assert.ok(combina("/mar", ["Maria"]));
  assert.ok(!combina("/ana", ["Maria"]));
  const clientes = [{ nome: "José" }, { nome: "Ana" }];
  assert.equal(filtrarPorTexto(clientes, "/", (c) => [c.nome]).length, 2);
  assert.deepEqual(filtrarPorTexto(clientes, "/ana", (c) => [c.nome]), [{ nome: "Ana" }]);
});
