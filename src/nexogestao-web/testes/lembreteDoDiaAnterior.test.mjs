// Lembrete do dia anterior: a mensagem do WhatsApp leva o dia, a hora certa (sem andar 3 horas) e o link da cliente.
import { test } from "node:test";
import assert from "node:assert/strict";
import { diaEHoraDoLembrete, mensagemDoLembrete, respostaDaCliente, respostaDaDuvida } from "../src/lib/lembreteDoDiaAnterior.ts";

test("dia e hora saem como a agenda guarda (hora de relógio)", () => {
  const r = diaEHoraDoLembrete("2026-12-26T09:00:00Z");
  assert.equal(r.hora, "09:00");
  assert.equal(r.data, "26/12");
  assert.equal(r.semana, "sábado");
});

test("mensagem usa o primeiro nome, o serviço, a loja e o link", () => {
  const link = "https://exemplo.app/lembrete/abc123";
  const m = mensagemDoLembrete({ clienteNome: "  Maria  Souza", servicoNome: "Escova", dataHora: "2026-12-26T14:30:00Z" }, "Studio Bela", link);
  assert.ok(m.startsWith("Mensagem automática do Studio Bela."));
  assert.ok(m.includes("Oi, Maria!"));
  assert.ok(m.includes("sábado (26/12), às 14:30: Escova no Studio Bela"));
  assert.ok(m.includes("confirma, remarca ou cancela"));
  assert.ok(m.endsWith(link));
  assert.ok(!m.includes("Souza"));
});

test("resposta da cliente vira texto curto para a dona", () => {
  assert.equal(respostaDaCliente("Confirmou"), "Confirmou pelo link ✓");
  assert.equal(respostaDaCliente("Cancelou"), "Cancelou pelo link");
  assert.equal(respostaDaCliente(null), null);
  assert.equal(respostaDaCliente("Outra"), null);
});

test("resposta da dúvida começa pronta: primeiro nome, loja, dia e hora do horário", () => {
  const r = respostaDaDuvida({ clienteNome: "Maria Souza", dataHoraAgendamento: "2026-12-31T14:00:00Z" }, "Studio Bela");
  assert.equal(r, "Oi, Maria! Aqui é do Studio Bela, sobre a sua dúvida do horário de 31/12 às 14:00: ");
});
