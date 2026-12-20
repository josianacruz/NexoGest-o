// Promoção numa tela só, com preço fácil de digitar.
import { test } from "node:test";
import assert from "node:assert/strict";
import { descontoPct, lerPreco, rodapeDaArte, rotaDaPromocao } from "../src/lib/promocao.ts";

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

import { chamadaDaArte, textoDoHorario } from "../src/lib/promocao.ts";

test("sem preço especial a arte não diz promoção", () => {
  assert.equal(chamadaDaArte("Promoção da semana", false), "Agenda aberta");
  assert.equal(chamadaDaArte("Promoção da semana", true), "Promoção da semana");
  assert.equal(chamadaDaArte("Novidade", false), "Novidade");
});

test("horário vago escrito por extenso", () => {
  assert.equal(textoDoHorario("2026-12-26", "14:00"), "Sábado, 26/12 às 14h");
  assert.equal(textoDoHorario("2026-12-28", "09:30"), "Segunda, 28/12 às 9h30");
  assert.equal(textoDoHorario("", ""), "Escolha o dia e a hora");
});

test("arte de divulgar não leva QR Code nem o endereço escrito; o Instagram fica se tiver", () => {
  assert.deepEqual(rodapeDaArte(""), { link: "" });
  assert.deepEqual(rodapeDaArte(" @salao "), { link: "", instagram: "@salao" });
  assert.equal("qrDataUrl" in rodapeDaArte("@salao"), false);
});
