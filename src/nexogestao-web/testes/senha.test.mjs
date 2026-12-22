// "Esqueci minha senha": a tela mostra o que falta na senha nova e lê o código do link do e-mail.
import { test } from "node:test";
import assert from "node:assert/strict";
import { oQueFaltaNaSenha, codigoDoEndereco } from "../src/lib/senha.ts";

test("senha de 10+ caracteres passa, mesmo sem símbolo; curta mostra o que falta", () => {
  assert.deepEqual(oQueFaltaNaSenha("cafe com bolo"), []);
  assert.deepEqual(oQueFaltaNaSenha("Salao@2026"), []);
  assert.deepEqual(oQueFaltaNaSenha("abc"), ["10 ou mais caracteres"]);
});

test("senha com o próprio e-mail não passa", () => {
  assert.deepEqual(oQueFaltaNaSenha("mariana1234567", "mariana@gmail.com"), ["tirar o seu e-mail da senha"]);
  assert.deepEqual(oQueFaltaNaSenha("cafe com bolo", "mariana@gmail.com"), []);
});

test("código vem do endereço do link", () => {
  assert.equal(codigoDoEndereco("?codigo=abcdefghijkl.mnop"), "abcdefghijkl.mnop");
  assert.equal(codigoDoEndereco(""), null);
  assert.equal(codigoDoEndereco("?codigo=x"), null);
});
