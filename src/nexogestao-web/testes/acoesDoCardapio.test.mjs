// Cardápio de serviços: um botão principal e o resto agrupado, sem botão que não funciona no aparelho.
import { test } from "node:test";
import assert from "node:assert/strict";
import { ROTULO_ACAO, dadosDaArteDeServicos, maisOpcoes } from "../src/lib/acoesDoCardapio.ts";

test("mais opções tem imagem, PDF e link; compartilhar só onde funciona", () => {
  assert.deepEqual(maisOpcoes(false), ["imagem", "pdf", "copiar"]);
  assert.deepEqual(maisOpcoes(true), ["imagem", "pdf", "compartilhar", "copiar"]);
});

test("rótulos curtos, para caber em fileira no celular", () => {
  for (const a of maisOpcoes(true)) assert.ok(ROTULO_ACAO[a].texto.length <= 12, a);
});

test("arte da tabela de serviços não leva QR Code, só o link escrito", () => {
  const d = dadosDaArteDeServicos({ nomeSalao: "Salão", servicos: [{ id: 1, nome: "Escova", preco: 80, duracaoMinutos: 60 }], mostrarDuracao: true, link: "nexo/agendar/1" });
  assert.equal("qrDataUrl" in d, false);
  assert.equal(d.link, "nexo/agendar/1");
});
