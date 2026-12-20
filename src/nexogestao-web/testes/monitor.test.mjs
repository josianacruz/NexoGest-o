// Tela Monitor da administradora: cores dos limites, velocidade e "há quanto tempo" em palavras simples.
import { test } from "node:test";
import assert from "node:assert/strict";
import { nivelDoUso, velocidade, haQuantoTempo, acabouDeAcordar } from "../src/lib/monitor.ts";

test("limite fica amarelo a partir de 70% e vermelho a partir de 90%", () => {
  assert.equal(nivelDoUso(10, 100).nivel, "ok");
  assert.equal(nivelDoUso(70, 100).nivel, "atencao");
  assert.equal(nivelDoUso(90, 100).nivel, "perigo");
  assert.equal(nivelDoUso(500, 100).pct, 100); // passou do limite: barra cheia, sem estourar a tela
  assert.equal(nivelDoUso(5, 0).pct, 0); // limite desconhecido não quebra
});

test("tempo de resposta vira rápido, lento ou muito lento", () => {
  assert.equal(velocidade(120).texto, "rápido");
  assert.equal(velocidade(1500).texto, "lento");
  assert.equal(velocidade(40000).nivel, "perigo");
  assert.equal(velocidade(null).texto, "sem medida");
});

test("último acesso em palavras", () => {
  const agora = new Date("2026-12-20T15:00:00Z");
  assert.equal(haQuantoTempo(null, agora), "nunca");
  assert.equal(haQuantoTempo("2026-12-20T14:59:40Z", agora), "agora há pouco");
  assert.equal(haQuantoTempo("2026-12-20T14:50:00Z", agora), "há 10 min");
  assert.equal(haQuantoTempo("2026-12-20T12:00:00Z", agora), "há 3 h");
  assert.equal(haQuantoTempo("2026-12-19T10:00:00Z", agora), "ontem");
  assert.equal(haQuantoTempo("2026-12-10T10:00:00Z", agora), "há 10 dias");
});

test("servidor ligado há menos de 5 minutos acabou de acordar", () => {
  const agora = new Date("2026-12-20T15:00:00Z");
  assert.equal(acabouDeAcordar("2026-12-20T14:58:00Z", agora), true);
  assert.equal(acabouDeAcordar("2026-12-20T13:00:00Z", agora), false);
});
