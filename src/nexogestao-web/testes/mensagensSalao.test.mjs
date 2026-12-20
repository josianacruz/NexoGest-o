// Marketing do salão: mensagens prontas e aniversário sem erro de digitação.
import { test } from "node:test";
import assert from "node:assert/strict";
import { formatarAniversario, mensagemAniversario, mensagemChamarDeVolta, normalizarAniversario } from "../src/lib/mensagensSalao.ts";
import { moduloDaRota } from "../src/lib/modulos.ts";

test("chamar de volta usa o primeiro nome, o link e termina em texto", () => {
  const m = mensagemChamarDeVolta("Maria Clara Souza", "Studio Joh", "https://x/agendar/1");
  assert.match(m, /^Oi, Maria!/);
  assert.match(m, /\nhttps:\/\/x\/agendar\/1\n/);
  assert.ok(m.endsWith("de novo!"));
  assert.doesNotMatch(mensagemChamarDeVolta("Ana", "Studio", null), /http/);
});

test("aniversário com e sem desconto", () => {
  assert.match(mensagemAniversario("Ana", "Studio", 15, null), /15% de desconto/);
  assert.doesNotMatch(mensagemAniversario("Ana", "Studio", 0, null), /desconto/);
  assert.match(mensagemAniversario("Ana", "Studio", 0, "https://x"), /Feliz aniversário/);
});

test("aniversário aceita jeitos comuns de digitar e recusa data que não existe", () => {
  assert.equal(normalizarAniversario("25/3"), "25/03");
  assert.equal(normalizarAniversario("2503"), "25/03");
  assert.equal(normalizarAniversario("29-02"), "29/02");
  assert.equal(normalizarAniversario(""), "");
  assert.equal(normalizarAniversario("31/04"), null);
  assert.equal(normalizarAniversario("abc"), null);
  assert.equal(formatarAniversario(7, 9), "07/09");
  assert.equal(formatarAniversario(null, 9), "");
});

test("telas novas têm a sua chave: chamar de volta é módulo próprio", () => {
  assert.equal(moduloDaRota("/marketing/chamar-de-volta"), "ChamarDeVolta");
  assert.equal(moduloDaRota("/marketing/aniversariantes"), "Clientes");
  assert.equal(moduloDaRota("/marketing"), "Marketing");
});
