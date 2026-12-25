// Melhorias para a dona leiga: busca de loja, aviso do código no login e Configurações.
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { combinaComBusca } from "../src/lib/buscaDeLoja.ts";

const ler = (arquivo) => fs.readFileSync(new URL(arquivo, import.meta.url), "utf8");

test("busca de loja ignora acento e maiúscula", () => {
  assert.equal(combinaComBusca("salao", ["Salão da Ju"]), true);
  assert.equal(combinaComBusca("JU", ["Salão da Ju"]), true);
  assert.equal(combinaComBusca("padaria", ["Salão da Ju"]), false);
  assert.equal(combinaComBusca("", ["qualquer"]), true);
});

test("busca de loja acha pelo telefone, com ou sem máscara", () => {
  assert.equal(combinaComBusca("(16) 99123", ["5516991234567"]), true);
  assert.equal(combinaComBusca("x", [null, undefined]), false);
});

test("login avisa do código por e-mail no aparelho novo e pede para não passar para ninguém", () => {
  const codigo = ler("../src/app/login/page.tsx");
  assert.match(codigo, /código de 6 números para o seu e-mail/);
  assert.match(codigo, /Não passe esse código para ninguém/);
});

test("configurações têm o botão fixo Salvar alterações e explicam o app autenticador", () => {
  const barra = ler("../src/app/_suave/SalvarAlteracoes.tsx");
  assert.match(barra, /Salvar alterações/);
  assert.match(barra, /Você mudou algo e ainda não salvou/);
  const cfg = ler("../src/app/(suave)/configuracoes/page.tsx");
  assert.match(cfg, /O que é o app autenticador/);
  for (const id of ["nome", "whatsapp"]) assert.match(cfg, new RegExp(`usePendente\\("${id}"`));
  assert.match(ler("../src/app/_suave/HorarioDeTrabalho.tsx"), /usePendente\("horario"/);
  assert.match(ler("../src/app/_suave/pix/PixDaLojaForm.tsx"), /usePendente\("pix"/);
});

test("pausar a loja explica o que acontece antes de confirmar", () => {
  const codigo = ler("../src/app/(suave)/admin/novos-clientes/page.tsx");
  assert.doesNotMatch(codigo, /window\.confirm/);
  assert.match(codigo, /Nada é apagado/);
  assert.match(codigo, /Sim, pausar a loja/);
});
