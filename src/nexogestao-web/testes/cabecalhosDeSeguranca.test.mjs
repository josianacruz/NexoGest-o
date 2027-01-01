// Auditoria de segurança (A4): toda página do site sai com as proteções do navegador.
import { test } from "node:test";
import assert from "node:assert/strict";
import { cabecalhosDeSeguranca, politicaDeConteudo } from "../src/lib/cabecalhosDeSeguranca.ts";

const mapa = (lista) => Object.fromEntries(lista.map((c) => [c.key.toLowerCase(), c.value]));

test("site não abre dentro de outro site e não adivinha tipo de arquivo", () => {
  const h = mapa(cabecalhosDeSeguranca("https://api.exemplo.com"));
  assert.equal(h["x-frame-options"], "DENY");
  assert.equal(h["x-content-type-options"], "nosniff");
  assert.match(h["content-security-policy"], /frame-ancestors 'none'/);
  assert.match(h["content-security-policy"], /object-src 'none'/);
  assert.match(h["strict-transport-security"], /max-age=\d{7,}/);
  assert.match(h["referrer-policy"], /strict-origin/);
});

test("câmera e localização só para o próprio site (localização: motoboy mostra onde está); microfone desligado", () => {
  const p = mapa(cabecalhosDeSeguranca(undefined))["permissions-policy"];
  assert.match(p, /camera=\(self\)/);
  assert.match(p, /microphone=\(\)/);
  assert.match(p, /geolocation=\(self\)/);
});

test("política completa libera só a API do sistema e o Open Food Facts para conexões", () => {
  const csp = politicaDeConteudo("https://nexogestao-api.onrender.com/");
  const conectar = csp.split("; ").find((d) => d.startsWith("connect-src"));
  assert.equal(conectar, "connect-src 'self' https://nexogestao-api.onrender.com https://world.openfoodfacts.org https://viacep.com.br https://brasilapi.com.br");
  assert.match(csp, /default-src 'self'/);
  assert.match(csp, /frame-src https:\/\/www\.openstreetmap\.org/);
});

test("endereço da API inválido ou vazio não quebra a política", () => {
  assert.doesNotThrow(() => politicaDeConteudo("não é endereço"));
  assert.match(politicaDeConteudo(undefined), /connect-src 'self' https:\/\/world.openfoodfacts.org https:\/\/viacep.com.br https:\/\/brasilapi.com.br/);
});
