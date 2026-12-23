// Auditoria de segurança, etapa 2: código digitado e resposta do login.
import { test } from "node:test";
import assert from "node:assert/strict";
import { limparCodigo, pedeCodigo } from "../src/lib/aparelho.ts";

test("código do e-mail vira só números; código de recuperação fica com letras", () => {
  assert.equal(limparCodigo(" 123 456 "), "123456");
  assert.equal(limparCodigo("1234567"), "123456");
  assert.equal(limparCodigo("AB2C-D3EF"), "ab2c-d3ef");
});

test("login que pede código é reconhecido", () => {
  assert.equal(pedeCodigo({ etapa: "email", desafio: "x", email: "a••@b.com" }), true);
  assert.equal(pedeCodigo({ etapa: "app", desafio: "x" }), true);
  assert.equal(pedeCodigo({ token: "t", refreshToken: "r" }), false);
});
