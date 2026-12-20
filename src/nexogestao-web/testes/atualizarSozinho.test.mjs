// A tela Avaliações e o número do menu se atualizam sozinhos a cada minuto, só com a tela à vista.
import { test, mock } from "node:test";
import assert from "node:assert/strict";
import { iniciarAtualizacao } from "../src/lib/atualizarSozinho.ts";

function paginaFalsa() {
  const ouvintes = new Set();
  return {
    visibilityState: "visible",
    addEventListener: (_t, f) => ouvintes.add(f),
    removeEventListener: (_t, f) => ouvintes.delete(f),
    voltar() { this.visibilityState = "visible"; for (const f of ouvintes) f(); },
    ouvintes,
  };
}

test("atualiza a cada minuto com a tela à vista e para quando a tela fecha", () => {
  mock.timers.enable({ apis: ["setInterval"] });
  const pagina = paginaFalsa();
  let vezes = 0;
  const parar = iniciarAtualizacao(() => vezes++, 60_000, pagina);

  mock.timers.tick(60_000);
  mock.timers.tick(60_000);
  assert.equal(vezes, 2);

  pagina.visibilityState = "hidden"; // celular bloqueado: não busca
  mock.timers.tick(180_000);
  assert.equal(vezes, 2);

  pagina.voltar(); // voltou pra tela: atualiza na hora
  assert.equal(vezes, 3);

  parar();
  mock.timers.tick(300_000);
  assert.equal(vezes, 3);
  assert.equal(pagina.ouvintes.size, 0);
  mock.timers.reset();
});

import { avisoDaVerificacao } from "../src/lib/avisoDaAvaliacao.ts";

test("'Ver se já responderam' sempre dá um retorno enquanto ainda não responderam", () => {
  assert.match(avisoDaVerificacao("AguardandoAvaliacao"), /Ainda não responderam/);
  assert.equal(avisoDaVerificacao("Orcada"), null); // já respondeu: a tela troca para os horários
});
