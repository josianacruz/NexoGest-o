// "Salvar senha?" no celular e no navegador: as telas de entrar, de criar conta e de senha nova precisam estar
// marcadas do jeito que o iPhone, o Android e o Chrome reconhecem.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { pedirParaGuardarSenha } from "../src/lib/guardarSenha.ts";

const ler = (caminho) => readFileSync(new URL(`../src/app/${caminho}`, import.meta.url), "utf8");

function janelaFalsa({ recusa = false } = {}) {
  const guardadas = [];
  class PasswordCredential {
    constructor(dados) {
      Object.assign(this, dados);
    }
  }
  const credentials = {
    async store(c) {
      if (recusa) throw new Error("recusou");
      assert.equal(this, credentials); // o navegador exige o this certo
      guardadas.push(c);
    },
  };
  return { janela: { PasswordCredential, navigator: { credentials } }, guardadas };
}

test("no Chrome e no Android, pede para guardar o e-mail e a senha", async () => {
  const { janela, guardadas } = janelaFalsa();
  assert.equal(await pedirParaGuardarSenha("  maria@gmail.com ", "cafe com bolo", janela), true);
  assert.equal(guardadas.length, 1);
  assert.equal(guardadas[0].id, "maria@gmail.com");
  assert.equal(guardadas[0].password, "cafe com bolo");
});

test("no iPhone (sem esse pedido) e quando a pessoa recusa, não dá erro", async () => {
  assert.equal(await pedirParaGuardarSenha("maria@gmail.com", "x", { navigator: {} }), false);
  assert.equal(await pedirParaGuardarSenha("maria@gmail.com", "x", janelaFalsa({ recusa: true }).janela), false);
  assert.equal(await pedirParaGuardarSenha("", "x", janelaFalsa().janela), false);
});

test("tela de entrar: e-mail como usuário, senha atual, e volta a esconder a senha antes de enviar", () => {
  const s = ler("login/page.tsx");
  assert.match(s, /<form[^>]*method="post"/);
  assert.match(s, /autoComplete="username"/);
  assert.match(s, /autoComplete="current-password"/);
  assert.match(s, /if \(mostrarSenha\) flushSync\(\(\) => setMostrarSenha\(false\)\)/);
});

test("criar conta: senha nova, e pede para guardar depois que a conta fica pronta", () => {
  const s = ler("cadastro/page.tsx");
  assert.match(s, /autoComplete="username"/);
  assert.match(s, /autoComplete="new-password"/);
  assert.match(s, /pedirParaGuardarSenha\(emailLimpo, senha\)/);
  assert.match(s, /if \(mostrarSenha\) flushSync/);
});

test("senha nova: diz de qual conta é e marca os dois campos como senha nova", () => {
  const s = ler("nova-senha/page.tsx");
  assert.match(s, /autoComplete="username"/);
  assert.equal((s.match(/autoComplete="new-password"/g) ?? []).length, 2);
  assert.match(s, /<form[^>]*method="post"/);
  assert.match(s, /if \(mostrar\) flushSync/);
});
