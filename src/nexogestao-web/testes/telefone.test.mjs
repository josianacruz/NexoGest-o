// Cadastro novo pede telefone com DDD; a tela Administração mostra o número de um jeito fácil de ler.
import { test } from "node:test";
import assert from "node:assert/strict";
import { telefoneDoCadastro, mostrarTelefone } from "../src/lib/telefone.ts";

test("aceita celular e fixo com DDD, com ou sem 55", () => {
  assert.equal(telefoneDoCadastro("(16) 99999-8888"), "5516999998888");
  assert.equal(telefoneDoCadastro("16 3333-4444"), "551633334444");
  assert.equal(telefoneDoCadastro("+55 16 99999-8888"), "5516999998888");
});

test("recusa vazio, sem DDD e DDD começando com 0", () => {
  assert.equal(telefoneDoCadastro(""), null);
  assert.equal(telefoneDoCadastro("99999-8888"), null);
  assert.equal(telefoneDoCadastro("(01) 99999-8888"), null);
});

test("mostra o número com DDD entre parênteses", () => {
  assert.equal(mostrarTelefone("5516999998888"), "(16) 99999-8888");
  assert.equal(mostrarTelefone("551633334444"), "(16) 3333-4444");
});
