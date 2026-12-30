// Lista de espera: a mensagem da vaga diz que é automática, leva só o primeiro nome, o dia e a hora (nada do serviço)
// e o link; e a agenda mostra em palavras simples o que cada uma aceita.
import { test } from "node:test";
import assert from "node:assert/strict";
import { PERIODOS_DA_ESPERA, diasParaEscolher, horariosDeMeiaEmMeiaHora, mensagemDaVaga, minutosRestantes, primeiroNome, quandoAceita, textoDaOferta } from "../src/lib/listaDeEspera.ts";

test("mensagem da vaga é automática, com primeiro nome, dia, hora e link", () => {
  const link = "https://exemplo.app/espera/abc123";
  const m = mensagemDaVaga({ clienteNome: " Carla  Souza ", dataHora: "2026-12-31T14:00:00Z" }, "Studio Bela", link);
  assert.ok(m.startsWith("Mensagem automática do Studio Bela."));
  assert.ok(m.includes("Oi, Carla!"));
  assert.ok(m.includes("quinta-feira (31/12), às 14:00"));
  assert.ok(m.includes("lista de espera"));
  assert.ok(m.includes("por 1 hora"));
  assert.ok(m.endsWith(link));
  assert.ok(!m.includes("Souza"));
});

test("prazo curto aparece em minutos", () => {
  const m = mensagemDaVaga({ clienteNome: "Bia", dataHora: "2026-12-31T14:00:00Z" }, "Studio", "x", 25);
  assert.ok(m.includes("por 25 minutos"));
  assert.ok(mensagemDaVaga({ clienteNome: "Bia", dataHora: "2026-12-31T14:00:00Z" }, "Studio", "x", 120).includes("por 2 horas"));
});

test("o que a cliente aceita vira frase curta", () => {
  assert.equal(quandoAceita({ dia: null, horaDe: null, horaAte: null }), "qualquer dia e horário");
  assert.equal(quandoAceita({ dia: null, horaDe: "09:00", horaAte: "12:00" }), "qualquer dia, 09:00 às 12:00");
  const hoje = new Date(2026, 11, 30, 10, 0);
  assert.equal(quandoAceita({ dia: "2026-12-31T00:00:00Z", horaDe: "14:00", horaAte: null }, hoje), "amanhã, a partir das 14:00");
  assert.equal(quandoAceita({ dia: "2026-12-30T00:00:00Z", horaDe: null, horaAte: null }, hoje), "hoje, qualquer horário");
});

test("rótulos e prazo restante", () => {
  assert.equal(primeiroNome("  Ana Lima"), "Ana");
  assert.equal(textoDaOferta("Aceita"), "Entrou no lugar ✓");
  assert.equal(textoDaOferta("SemResposta"), "Não respondeu a tempo");
  // ExpiraEm vem no relógio de Brasília (3 horas atrás do UTC).
  const agora = new Date("2026-12-30T18:00:00Z"); // 15:00 em Brasília
  assert.equal(minutosRestantes("2026-12-30T15:40:00Z", agora), 40);
  assert.equal(minutosRestantes("2026-12-30T14:00:00Z", agora), 0);
  assert.equal(minutosRestantes(null, agora), null);
});

test("escolha do dia: hoje, amanhã e os próximos, sem precisar do seletor do celular", () => {
  const dias = diasParaEscolher(14, new Date(2026, 11, 30, 19, 5));
  assert.equal(dias.length, 14);
  assert.deepEqual(dias[0], { chave: "2026-12-30", rotulo: "Hoje" });
  assert.deepEqual(dias[1], { chave: "2026-12-31", rotulo: "Amanhã" });
  assert.equal(dias[2].chave, "2027-01-01");
  assert.match(dias[2].rotulo, /^sex 1\/1$/);
});

test("faixas de horário e horários de meia em meia hora começam vazios em Qualquer", () => {
  assert.deepEqual(PERIODOS_DA_ESPERA[0], { id: "qualquer", rotulo: "Qualquer horário", de: "", ate: "" });
  assert.equal(PERIODOS_DA_ESPERA.find((p) => p.id === "tarde").de, "12:00");
  const h = horariosDeMeiaEmMeiaHora();
  assert.equal(h[0], "06:00");
  assert.equal(h[1], "06:30");
  assert.equal(h.at(-1), "23:00");
  assert.ok(!h.includes("18:29"));
});
