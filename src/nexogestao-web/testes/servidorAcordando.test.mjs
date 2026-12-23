// Servidor dormindo (plano grátis do Render): o site pede para aguardar e tenta de novo sozinho, sem culpar a internet.
// "Sem conexão com a internet" só aparece quando o navegador está mesmo offline.
import { test, beforeEach } from "node:test";
import assert from "node:assert/strict";
import {
  API_URL,
  EVENTO_REDE,
  FalhaDeRede,
  ajustesDeAcordar,
  apiFetch,
  marcarServidorAcordado,
  mensagemDeRede,
  reiniciarEstadoDoServidor,
  textoDaFaixa,
  textoSemResposta,
  tipoSemResposta,
} from "../src/lib/api.ts";

const eventos = [];
globalThis.window = new EventTarget();
window.addEventListener(EVENTO_REDE, (e) => eventos.push(e.detail));

function online(sim) {
  Object.defineProperty(globalThis, "navigator", { value: { onLine: sim }, configurable: true, writable: true });
}

beforeEach(() => {
  reiniciarEstadoDoServidor();
  eventos.length = 0;
  online(true);
  Object.assign(ajustesDeAcordar, { sonoMs: 10 * 60_000, limiteMs: 2_000, tentativaMs: 500, pausaMs: 5, faixaDepoisDeMs: 0 });
});

const ok = () => new Response("ok", { status: 200 });
const semResposta = () => Promise.reject(new TypeError("Failed to fetch"));
const esperar = (ms) => new Promise((r) => setTimeout(r, ms));

test("a faixa pede para aguardar e só o tipo offline fala de internet", () => {
  assert.equal(textoDaFaixa("acordando"), "Acordando o sistema, só um instante...");
  assert.match(mensagemDeRede("sem-conexao"), /internet/);
  for (const tipo of ["acordando", "demora", "servidor-ocupado"]) {
    assert.doesNotMatch(mensagemDeRede(tipo), /internet|sinal|conexão/i, tipo);
    assert.doesNotMatch(textoDaFaixa(tipo), /internet|sinal|conexão/i, tipo);
    assert.match(mensagemDeRede(tipo), /O que você digitou continua aqui/, tipo);
  }
});

test("sem resposta com o celular online é o sistema acordando; offline é falta de internet", () => {
  online(true);
  assert.equal(tipoSemResposta(), "acordando");
  assert.doesNotMatch(textoSemResposta(), /internet/);
  online(false);
  assert.equal(tipoSemResposta(), "sem-conexao");
  assert.match(textoSemResposta(), /internet/);
});

test("servidor dormindo: espera acordar, mostra 'acordando' e depois faz a chamada", async () => {
  const chamadas = [];
  let cutucadas = 0;
  globalThis.fetch = async (url, init) => {
    chamadas.push(`${init?.method ?? "GET"} ${url}`);
    if (url === `${API_URL}/health`) return ++cutucadas < 3 ? semResposta() : ok();
    return new Response("{}", { status: 200 });
  };
  const res = await apiFetch(`${API_URL}/api/auth/login`, { method: "POST", body: "{}" });
  assert.equal(res.status, 200);
  assert.equal(cutucadas, 3);
  // a gravação só sai depois que o servidor respondeu, e uma vez só
  assert.deepEqual(chamadas.filter((c) => !c.endsWith("/health")), [`POST ${API_URL}/api/auth/login`]);
  assert.equal(chamadas.at(-1), `POST ${API_URL}/api/auth/login`);
  assert.deepEqual(eventos[0], { ok: false, tipo: "acordando" });
  assert.equal(eventos.at(-1).ok, true);
  assert.ok(!eventos.some((e) => e.tipo === "sem-conexao"));
});

test("servidor que falou há pouco não é cutucado de novo", async () => {
  marcarServidorAcordado();
  const chamadas = [];
  globalThis.fetch = async (url) => {
    chamadas.push(url);
    return ok();
  };
  await apiFetch(`${API_URL}/api/empresas/1/produtos`);
  assert.deepEqual(chamadas, [`${API_URL}/api/empresas/1/produtos`]);
});

test("gravação sem resposta com internet: não repete, avisa 'acordando' e não fala de internet", async () => {
  marcarServidorAcordado();
  let gravacoes = 0;
  globalThis.fetch = async (url) => {
    if (url === `${API_URL}/health`) return ok();
    gravacoes++;
    return semResposta();
  };
  await assert.rejects(apiFetch(`${API_URL}/api/empresas/1/vendas`, { method: "POST", body: "{}" }), (e) => {
    assert.ok(e instanceof FalhaDeRede);
    assert.equal(e.tipo, "acordando");
    assert.doesNotMatch(e.message, /internet/);
    return true;
  });
  assert.equal(gravacoes, 1);
  assert.deepEqual(eventos[0], { ok: false, tipo: "acordando" });
  await esperar(50); // a cutucada em segundo plano responde e a faixa some sozinha
  assert.equal(eventos.at(-1).ok, true);
});

test("leitura sem resposta: espera o servidor acordar e tenta de novo sozinha", async () => {
  marcarServidorAcordado();
  let leituras = 0;
  globalThis.fetch = async (url) => {
    if (url === `${API_URL}/health`) return ok();
    return ++leituras === 1 ? semResposta() : new Response("[]", { status: 200 });
  };
  const res = await apiFetch(`${API_URL}/api/empresas/1/clientes`);
  assert.equal(res.status, 200);
  assert.equal(leituras, 2);
});

test("celular offline: aí sim avisa que está sem internet, sem ficar cutucando o servidor", async () => {
  online(false);
  const chamadas = [];
  globalThis.fetch = async (url) => {
    chamadas.push(url);
    return semResposta();
  };
  await assert.rejects(apiFetch(`${API_URL}/api/empresas/1/vendas`, { method: "POST", body: "{}" }), (e) => {
    assert.equal(e.tipo, "sem-conexao");
    assert.match(e.message, /internet/);
    return true;
  });
  assert.ok(!chamadas.includes(`${API_URL}/health`));
  assert.deepEqual(eventos.at(-1), { ok: false, tipo: "sem-conexao" });
});

test("servidor que não acorda no limite: troca 'acordando' por 'demorando' e segue para a chamada", async () => {
  Object.assign(ajustesDeAcordar, { limiteMs: 60, pausaMs: 10 });
  let gravacoes = 0;
  globalThis.fetch = async (url) => {
    if (url === `${API_URL}/health`) return semResposta();
    gravacoes++;
    return semResposta();
  };
  await assert.rejects(apiFetch(`${API_URL}/api/empresas/1/vendas`, { method: "POST", body: "{}" }), FalhaDeRede);
  assert.equal(gravacoes, 1);
  assert.ok(eventos.some((e) => e.tipo === "demora"));
  assert.ok(!eventos.some((e) => e.tipo === "sem-conexao"));
});
