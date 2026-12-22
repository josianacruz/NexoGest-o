import { test } from "node:test";
import assert from "node:assert/strict";
import { mostraCoisasDaDona, mostraMenuPlataforma, mostraSeletorDeEmpresa } from "../src/lib/verComoCliente.ts";

const dona = { ehAdmin: false, verComoCliente: false };
const admin = { ehAdmin: true, verComoCliente: false };
const adminComoCliente = { ehAdmin: true, verComoCliente: true };

test("seção Plataforma some quando a administradora marca Ver como a cliente", () => {
  assert.equal(mostraMenuPlataforma(admin), true);
  assert.equal(mostraMenuPlataforma(adminComoCliente), false);
  assert.equal(mostraMenuPlataforma(dona), false);
  // a caixinha guardada no aparelho não dá nada de administradora para quem não é
  assert.equal(mostraMenuPlataforma({ ehAdmin: false, verComoCliente: true }), false);
});

test("seletor com todas as empresas some em Ver como a cliente", () => {
  assert.equal(mostraSeletorDeEmpresa({ ...admin, quantidadeDeEmpresas: 14 }), true);
  assert.equal(mostraSeletorDeEmpresa({ ...adminComoCliente, quantidadeDeEmpresas: 14 }), false);
  assert.equal(mostraSeletorDeEmpresa({ ...dona, quantidadeDeEmpresas: 1 }), false);
  assert.equal(mostraSeletorDeEmpresa({ ...dona, quantidadeDeEmpresas: 2 }), true); // dona com duas lojas continua escolhendo
});

test("aviso do teste grátis aparece para a dona e em Ver como a cliente", () => {
  assert.equal(mostraCoisasDaDona(dona), true);
  assert.equal(mostraCoisasDaDona(adminComoCliente), true);
  assert.equal(mostraCoisasDaDona(admin), false);
});
