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
