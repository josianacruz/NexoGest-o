// Cardápio de comidas e bebidas do salão.
import { test } from "node:test";
import assert from "node:assert/strict";
import { corpoDeAtualizacao, dadosDaArteDeComidas, itensDoCardapio, tipoDoItem } from "../src/lib/cardapioComidas.ts";
import { moduloDaRota } from "../src/lib/modulos.ts";

test("reconhece comida e bebida, também no plural e em minúscula", () => {
  assert.equal(tipoDoItem("Comidas"), "Comida");
  assert.equal(tipoDoItem("bebida"), "Bebida");
  assert.equal(tipoDoItem("roupa"), null);
});

test("lista só comidas e bebidas ativas, comidas primeiro", () => {
  const lista = itensDoCardapio([
    { id: 1, nome: "Suco", categoria: "Bebida", preco: 8, ativo: true },
    { id: 2, nome: "Calça jeans", categoria: "roupa", preco: 109, ativo: true },
    { id: 3, nome: "Brigadeiro", categoria: "Comida", preco: 4, ativo: true },
    { id: 4, nome: "Bolo", categoria: "Comida", preco: 9, ativo: false },
  ]);
  assert.deepEqual(lista.map((i) => i.nome), ["Brigadeiro", "Suco"]);
});

test("editar pelo cardápio não estraga custo nem estoque antigos (nem negativos)", () => {
  const c = corpoDeAtualizacao({ id: 4, nome: "X-bacon", categoria: "Comida", preco: 21.9, ativo: true, custo: 10, estoque: -6, estoqueMinimo: 0 }, { preco: 19.9 });
  assert.equal(c.preco, 19.9);
  assert.equal(c.custo, 10);
  assert.equal(c.estoque, 0);
  assert.equal(c.categoria, "Comida");
  assert.equal(corpoDeAtualizacao({ id: 1, nome: "a", categoria: "Comida", preco: 1, ativo: true }, { ativo: false }).ativo, false);
});

test("a aba Cardápio abre para quem tem serviços", () => {
  assert.equal(moduloDaRota("/cardapio"), "Servicos");
});

test("arte de comidas não leva QR Code nem link de agendar", () => {
  const d = dadosDaArteDeComidas([{ id: 1, nome: "X-bacon", categoria: "Comida", preco: 21.9, ativo: true }], { nomeSalao: "Salão" });
  assert.equal("qrDataUrl" in d, false);
  assert.equal(d.link, "");
  assert.equal(d.titulo, "Cardápio");
  assert.deepEqual(d.servicos, [{ id: 1, nome: "X-bacon", preco: 21.9, duracaoMinutos: 0 }]);
});
