// Contas de hoje do salão.
import { test } from "node:test";
import assert from "node:assert/strict";
import { FORMAS_DE_PAGAR, ordenarContas, resumoDoDia } from "../src/lib/contasDoSalao.ts";

const conta = (id, hora, total, fechada) => ({ id, nome: "C" + id, agendamentoId: null, hora, servicoNome: null, valorServico: 0, itens: [], total, fechada, formaPagamento: null });

test("abertas primeiro, pela hora; fechadas no fim", () => {
  const r = ordenarContas([conta(1, "2026-12-20T15:00:00Z", 10, true), conta(2, "2026-12-20T14:00:00Z", 10, false), conta(3, "2026-12-20T09:00:00Z", 10, false)]);
  assert.deepEqual(r.map((c) => c.id), [3, 2, 1]);
});

test("resumo conta abertas e soma só o que já foi recebido", () => {
  assert.deepEqual(resumoDoDia([conta(1, "a", 80.1, true), conta(2, "b", 5, false), conta(3, "c", 9.9, true)]), { abertas: 1, recebido: 90 });
});

test("os quatro jeitos de pagar batem com o que a API aceita", () => {
  assert.deepEqual(FORMAS_DE_PAGAR.map((f) => f.valor), ["pix", "dinheiro", "credito", "debito"]);
});
