// "Esqueci minha senha": a tela mostra o que falta na senha nova e lê o código do link do e-mail.
import { test } from "node:test";
import assert from "node:assert/strict";
import { oQueFaltaNaSenha, codigoDoEndereco } from "../src/lib/senha.ts";

test("senha forte passa; fraca mostra o que falta", () => {
  assert.deepEqual(oQueFaltaNaSenha("Salao@2026"), []);
  assert.deepEqual(oQueFaltaNaSenha("abc"), ["6 ou mais caracteres", "uma letra maiúscula", "um número", "um símbolo (ex.: ! @ #)"]);
});

test("código vem do endereço do link", () => {
  assert.equal(codigoDoEndereco("?codigo=abcdefghijkl.mnop"), "abcdefghijkl.mnop");
  assert.equal(codigoDoEndereco(""), null);
  assert.equal(codigoDoEndereco("?codigo=x"), null);
});
