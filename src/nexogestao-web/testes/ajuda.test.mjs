// Botão "?" de ajuda: cada dica aponta para um elemento que existe no código, e o balão sempre cabe na tela.
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { AJUDA_DAS_TELAS, dicasPresentes, posicaoDoBalao } from "../src/lib/ajuda.ts";
import { passosDoTour } from "../src/lib/tour.ts";

function arquivos(dir) {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? arquivos(path.join(dir, e.name)) : e.name.endsWith(".tsx") ? [path.join(dir, e.name)] : []));
}
const codigo = arquivos(new URL("../src/app", import.meta.url).pathname).map((f) => fs.readFileSync(f, "utf8")).join("\n");

test("cada dica aponta para um data-ajuda que existe nas telas", () => {
  for (const [tela, dicas] of Object.entries(AJUDA_DAS_TELAS)) {
    for (const d of dicas) assert.ok(codigo.includes(`data-ajuda="${d.alvo}"`) || codigo.includes(`ajuda="${d.alvo}"`), `${tela}: ${d.alvo} não está marcado em nenhuma tela`);
  }
});

test("nenhum alvo repetido entre telas", () => {
  const todos = Object.values(AJUDA_DAS_TELAS).flat().map((d) => d.alvo);
  assert.equal(new Set(todos).size, todos.length);
});

test("toda tela do tour tem ajuda própria", () => {
  const tipos = ["Beleza", "Alimentacao", "Comercio", "Servicos"];
  const modulos = ["Clientes", "Agenda", "Servicos", "Produtos", "Vendas", "Comandas", "Interesses", "Cobrancas", "Marketing", "Financeiro"];
  for (const tipoNegocio of tipos) {
    for (const p of passosDoTour({ modulos, comandasHabilitadas: true, tipoNegocio })) {
      if (p.id === "fim") continue;
      assert.ok(AJUDA_DAS_TELAS[p.href]?.length, `${tipoNegocio}: ${p.href} sem ajuda`);
    }
  }
});

test("textos curtos, para caber no balão do celular", () => {
  for (const d of Object.values(AJUDA_DAS_TELAS).flat()) {
    assert.ok(d.titulo.length <= 28, d.titulo);
    assert.ok(d.texto.length <= 120, `${d.alvo}: ${d.texto.length}`);
  }
});

test("só mostra as dicas cujo elemento está na tela, na ordem", () => {
  const naTela = new Set(["venda-finalizar", "venda-nova"]);
  assert.deepEqual(dicasPresentes("/vendas", (a) => naTela.has(a)).map((d) => d.alvo), ["venda-nova", "venda-finalizar"]);
  assert.deepEqual(dicasPresentes("/tela-que-nao-existe", () => true), []);
});

test("balão embaixo do campo quando cabe, em cima quando não cabe, sempre dentro da tela", () => {
  const tela = { largura: 390, altura: 844 };
  const balao = { largura: 340, altura: 180 };
  const emCima = posicaoDoBalao({ top: 100, bottom: 140, left: 20, width: 350 }, tela, balao);
  assert.equal(emCima.embaixo, true);
  assert.equal(emCima.top, 152);
  const noFim = posicaoDoBalao({ top: 760, bottom: 800, left: 300, width: 80 }, tela, balao);
  assert.equal(noFim.embaixo, false);
  assert.ok(noFim.top + balao.altura <= 760);
  assert.ok(noFim.left >= 12 && noFim.left + balao.largura <= tela.largura - 12 + 0.01);
  assert.ok(noFim.seta > balao.largura / 2, "a seta aponta para o lado direito, onde está o botão");
});
