import { test } from "node:test";
import assert from "node:assert/strict";
import { abrirPontoNoMapa, mapaDoMotoboy, minutosEntre, periodoDoRelatorio, tempoEscrito } from "../src/lib/entregas.ts";

test("mapa grátis do OpenStreetMap com o alfinete do motoboy", () => {
  const u = new URL(mapaDoMotoboy(-21.17781, -47.81031));
  assert.equal(u.origin, "https://www.openstreetmap.org");
  assert.equal(u.searchParams.get("marker"), "-21.17781,-47.81031");
  assert.equal(u.searchParams.get("bbox"), "-47.81631,-21.18381,-47.80431,-21.17181");
  assert.match(abrirPontoNoMapa(-21.17781, -47.81031), /query=-21\.17781,-47\.81031$/);
});

test("tempo da entrega escrito do jeito que a gente fala", () => {
  assert.equal(minutosEntre("2026-12-30T10:00:00Z", "2026-12-30T10:18:00Z"), 18);
  assert.equal(minutosEntre(null, "2026-12-30T10:18:00Z"), null);
  assert.equal(tempoEscrito(18), "18 min");
  assert.equal(tempoEscrito(65), "1 h 05 min");
  assert.equal(tempoEscrito(null), "—");
});

test("períodos do relatório em dias de Brasília", () => {
  const agora = new Date("2026-12-30T02:00:00Z"); // ainda dia 29 em Brasília
  assert.deepEqual(periodoDoRelatorio("hoje", agora), { de: "2026-12-29", ate: "2026-12-29" });
  assert.deepEqual(periodoDoRelatorio("ontem", agora), { de: "2026-12-28", ate: "2026-12-28" });
  assert.deepEqual(periodoDoRelatorio("7dias", agora), { de: "2026-12-23", ate: "2026-12-29" });
  assert.deepEqual(periodoDoRelatorio("mes", agora), { de: "2026-12-01", ate: "2026-12-29" });
});
