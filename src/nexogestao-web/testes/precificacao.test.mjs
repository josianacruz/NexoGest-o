// Precificação do cadastro (depósito e varejo): custo, markup, venda, margem real e lucro.
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  lucroEmReais,
  margemReal,
  markupPercentual,
  mostraPrecificacao,
  resumoDaPrecificacao,
  textoDaVenda,
  textoDoMarkup,
  vendaPeloMarkup,
  vendeComPrejuizo,
} from "../src/lib/precificacao.ts";
import { custoDoCombo } from "../src/lib/combos.ts";

test("exemplo da dona: custo R$ 10,45 e venda R$ 20,00", () => {
  assert.equal(markupPercentual(10.45, 20), 91.4);
  assert.equal(margemReal(10.45, 20), 47.8);
  assert.equal(lucroEmReais(10.45, 20), 9.55);
  assert.equal(resumoDaPrecificacao("10.45", "20").texto, "Margem real: 47,8% | Lucro: R$ 9,55");
  assert.equal(resumoDaPrecificacao("10.45", "20").prejuizo, false);
});

test("mudar custo ou markup recalcula a venda; mudar a venda recalcula o markup", () => {
  assert.equal(vendaPeloMarkup(10.45, 91.4), 20);
  assert.equal(textoDaVenda("10.45", "91.4"), "20.00");
  assert.equal(textoDaVenda("10", "50"), "15.00");
  assert.equal(textoDaVenda("10", "0"), "10.00");
  assert.equal(textoDoMarkup("10.45", "20"), "91.4");
  assert.equal(textoDoMarkup("10", "15"), "50");
  assert.equal(textoDaVenda("10,45", "91,4"), "20.00"); // aceita vírgula
});

test("custo zero não divide por zero: markup e margem 0%", () => {
  assert.equal(markupPercentual(0, 20), 0);
  assert.equal(margemReal(0, 20), 0);
  assert.equal(lucroEmReais(0, 20), 0);
  assert.equal(textoDoMarkup("0", "20"), "");
  assert.equal(textoDaVenda("0", "50"), "");
  const r = resumoDaPrecificacao("0", "20");
  assert.equal(r.texto, "Margem real: 0,0% | Lucro: R$ 0,00");
  assert.equal(r.semCusto, true);
  assert.equal(r.prejuizo, false);
  assert.equal(resumoDaPrecificacao("", "").texto, "Margem real: 0,0% | Lucro: R$ 0,00");
});

test("venda menor que o custo é prejuízo (resumo em vermelho)", () => {
  assert.equal(vendeComPrejuizo(10, 8), true);
  assert.equal(vendeComPrejuizo(10, 10), false);
  assert.equal(vendeComPrejuizo(10, 0), false); // venda ainda não digitada
  const r = resumoDaPrecificacao("10", "8");
  assert.equal(r.prejuizo, true);
  assert.equal(r.texto, "Margem real: -25,0% | Lucro: R$ -2,00");
  assert.equal(markupPercentual(10, 8), -20);
});

test("combo: custo é a soma de custo × quantidade dos itens, e a margem sai dele", () => {
  const custos = new Map([[1, 4.99], [2, 2.5], [3, 0.2]]);
  const custo = custoDoCombo([{ produtoId: 1, quantidade: 2 }, { produtoId: 2, quantidade: 1 }, { produtoId: 3, quantidade: 1 }], custos);
  assert.equal(custo, 12.68);
  assert.equal(resumoDaPrecificacao(custo, 25).texto, "Margem real: 49,3% | Lucro: R$ 12,32");
  assert.equal(textoDaVenda(custo, "100"), "25.36");
});

test("só no comércio (varejo e depósito), não no salão, clínica, lanchonete ou serviços", () => {
  assert.equal(mostraPrecificacao(0, "Loja"), true);
  assert.equal(mostraPrecificacao("Comercio", "Loja"), true);
  assert.equal(mostraPrecificacao(1, "Alimentacao"), false);
  assert.equal(mostraPrecificacao(2, "Salao"), false);
  assert.equal(mostraPrecificacao(3, "Salao"), false);
  assert.equal(mostraPrecificacao(4, "ServicosGerais"), false);
  assert.equal(mostraPrecificacao(undefined, "Loja"), true);
  assert.equal(mostraPrecificacao(undefined, "Salao"), false);
});
