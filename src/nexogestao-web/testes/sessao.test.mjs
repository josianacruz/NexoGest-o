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
  assert.match(login, /obterToken\(\) \|\| obterRefreshToken\(\)\) router\.replace\("\/inicio"\)/);
  assert.match(login, /Manter conectado neste aparelho/);
});

const auth = readFileSync(new URL("../src/lib/auth.ts", import.meta.url), "utf8");
const shell = readFileSync(new URL("../src/app/_suave/ShellSuave.tsx", import.meta.url), "utf8");

test("Sair avisa antes que a senha será pedida de novo e a tela não promete guardar a senha", () => {
  assert.match(auth, /confirmarSair/);
  assert.match(auth, /precisar digitar a senha de novo/);
  assert.match(auth, /só feche o sistema/);
  assert.match(shell, /if \(!confirmarSair\(\)\) return;/);
  assert.doesNotMatch(login, /celular pergunta se você quer guardar a senha/);
  assert.match(login, /fechar e abrir não pede a senha/);
});

test("Manter conectado desmarcado não deixa a sessão salva no aparelho", () => {
  assert.match(auth, /manterConectado \? localStorage : sessionStorage/);
  assert.match(login, /salvarSessao\(data\.token, data\.refreshToken, lembrar\)/);
});
