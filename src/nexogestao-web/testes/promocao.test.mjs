// Promoção numa tela só, com preço fácil de digitar.
import { test } from "node:test";
import assert from "node:assert/strict";
import { descontoPct, lerPreco, rotaDaPromocao } from "../src/lib/promocao.ts";

test("salão (serviços) vai para a promoção do serviço; loja continua na de produto", () => {
  assert.equal(rotaDaPromocao(["Agenda", "Servicos", "Marketing"]), "/marketing/story-servico");
  assert.equal(rotaDaPromocao(["Produtos", "Vendas", "Marketing"]), "/marketing/promocao");
});

test("preço aceita vírgula, ponto e milhar", () => {
  assert.equal(lerPreco("79,90"), 79.9);
  assert.equal(lerPreco("79.90"), 79.9);
  assert.equal(lerPreco("1.200,50"), 1200.5);
  assert.equal(lerPreco(""), null);
  assert.equal(lerPreco("abc"), null);
});

test("desconto só quando o preço especial é menor", () => {
  assert.equal(descontoPct(100, 80), 20);
  assert.equal(descontoPct(100, 100), null);
  assert.equal(descontoPct(0, 10), null);
});

import { chaveDoLogo, lerIdDoLogo } from "../src/lib/logoDaLoja.ts";

test("logo guardada por loja e lida com segurança", () => {
  assert.equal(chaveDoLogo(7), "nexo_logo_7");
  assert.equal(lerIdDoLogo("12"), 12);
  assert.equal(lerIdDoLogo(null), null);
  assert.equal(lerIdDoLogo("abc"), null);
  assert.equal(lerIdDoLogo("-3"), null);
});
