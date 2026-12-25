// Manter conectado no celular: falha passageira ao renovar a sessão (servidor acordando,
// rede oscilando) nunca apaga o login salvo; só sessão expirada de verdade pede a senha.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const sessao = readFileSync(new URL("../src/lib/sessao.ts", import.meta.url), "utf8");
const login = readFileSync(new URL("../src/app/login/page.tsx", import.meta.url), "utf8");

test("só 400/401/403 encerram a sessão; 429 e 5xx são passageiros", () => {
  assert.match(sessao, /status === 400 \|\| status === 401 \|\| status === 403/);
  assert.doesNotMatch(sessao, /renovacaoExpirouDeVerdade[\s\S]{0,200}429/);
});

test("falha temporária mantém a sessão salva e quem já entrou vai direto pro Início", () => {
  assert.match(sessao, /renovacao === "temporaria"\) return resposta/);
  assert.match(sessao, /catch \{\s*return "temporaria";/);
  assert.match(login, /else if \(obterToken\(\) \|\| obterRefreshToken\(\)\) router\.replace\("\/inicio"\)/);
  assert.match(login, /Manter conectado neste aparelho/);
});

const auth = readFileSync(new URL("../src/lib/auth.ts", import.meta.url), "utf8");
const shell = readFileSync(new URL("../src/app/_suave/ShellSuave.tsx", import.meta.url), "utf8");

test("Sair mantém o login salvo neste aparelho e voltar não pede a senha", () => {
  assert.match(auth, /sairMantendoLogin/);
  assert.match(auth, /CHAVE_SAIU/);
  assert.doesNotMatch(auth, /confirmarSair/);
  assert.doesNotMatch(auth, /precisar digitar a senha de novo/);
  assert.match(shell, /sairMantendoLogin\(\);/);
  assert.doesNotMatch(shell, /encerrarSessao/);
  assert.match(login, /Entrar de novo/);
  assert.match(login, /voltar sem digitar a senha/);
  assert.match(login, /Entrar com outra conta/);
  assert.doesNotMatch(login, /celular pergunta se você quer guardar a senha/);
});

test("Manter conectado desmarcado não deixa a sessão salva no aparelho", () => {
  assert.match(auth, /manterConectado \? localStorage : sessionStorage/);
  assert.match(login, /salvarSessao\(data\.token, data\.refreshToken, lembrar\)/);
});

test("recusa de refresh antigo não apaga a sessão nova salva por outra aba", () => {
  assert.match(sessao, /navigator\.locks\.request\("nexo-renovar-sessao"/);
  assert.match(sessao, /atual !== usado\) resultado = await tentarRenovar\(atual\)/);
  assert.match(sessao, /atual !== refreshQueExpirou\) return;/);
});
