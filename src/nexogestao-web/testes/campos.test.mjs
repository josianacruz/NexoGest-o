import { test } from "node:test";
import assert from "node:assert/strict";
import { filtrarNomeDePessoa, erroNomeDePessoa, filtrarNomeDeItem, mascaraTelefone, telefoneComDDD, mascaraCEP, montarEnderecoDoCep, filtrarValor, filtrarQuantidade, mascaraCPF, mascaraCNPJ, cpfValido, cnpjValido, mascaraDocumento, erroDocumento } from "../src/lib/campos.ts";

test("nome de pessoa: tira número e símbolo ao digitar", () => {
  assert.equal(filtrarNomeDePessoa("Maria123"), "Maria");
  assert.equal(filtrarNomeDePessoa("João D'Ávila"), "João D'Ávila");
  assert.equal(filtrarNomeDePessoa("Ana@#$  Paula"), "Ana Paula");
  assert.equal(filtrarNomeDePessoa("  -Bia"), "Bia");
  assert.equal(erroNomeDePessoa("Maria 2"), "Escreva o nome só com letras (pode ter acento, espaço e hífen), sem números nem símbolos.");
  assert.equal(erroNomeDePessoa("Ana-Clara"), null);
  assert.equal(erroNomeDePessoa("A"), "Escreva o nome completo.");
});

test("nome de produto: tira só símbolo estranho", () => {
  assert.equal(filtrarNomeDeItem("<b>Coca-Cola 2 L</b>"), "bCoca-Cola 2 L/b");
  assert.equal(filtrarNomeDeItem("X-Burguer (duplo) 50%"), "X-Burguer (duplo) 50%");
});

test("telefone com máscara e DDD", () => {
  assert.equal(mascaraTelefone("16999998888"), "(16) 99999-8888");
  assert.equal(mascaraTelefone("1633334444"), "(16) 3333-4444");
  assert.equal(mascaraTelefone("+55 16 99999-8888"), "(16) 99999-8888");
  assert.equal(mascaraTelefone("abc16"), "(16");
  assert.equal(telefoneComDDD("(16) 99999-8888"), true);
  assert.equal(telefoneComDDD("99999-8888"), false);
  assert.equal(telefoneComDDD("(01) 99999-8888"), false);
});

test("CEP com máscara e endereço do ViaCEP", () => {
  assert.equal(mascaraCEP("14010000"), "14010-000");
  assert.equal(mascaraCEP("14010"), "14010");
  assert.equal(mascaraCEP("cep 14010-0009"), "14010-000");
  assert.equal(
    montarEnderecoDoCep({ logradouro: "Rua Exemplo", bairro: "Centro", localidade: "Ribeirão Preto", uf: "SP", cep: "14010-000" }),
    "Rua Exemplo, Centro, Ribeirão Preto/SP, CEP 14010-000",
  );
  assert.equal(montarEnderecoDoCep({ erro: true }), null);
  assert.equal(montarEnderecoDoCep(null), null);
});

test("valor e quantidade só com número", () => {
  assert.equal(filtrarValor("R$ 19.90"), "19,90");
  assert.equal(filtrarValor("-5"), "5");
  assert.equal(filtrarValor("10,999"), "10,99");
  assert.equal(filtrarQuantidade("-3a"), "3");
});

test("CPF e CNPJ com máscara e dígito", () => {
  assert.equal(mascaraCPF("52998224725"), "529.982.247-25");
  assert.equal(cpfValido("529.982.247-25"), true);
  assert.equal(cpfValido("529.982.247-24"), false);
  assert.equal(cpfValido("111.111.111-11"), false);
  assert.equal(mascaraCNPJ("11222333000181"), "11.222.333/0001-81");
  assert.equal(cnpjValido("11.222.333/0001-81"), true);
  assert.equal(cnpjValido("11.222.333/0001-80"), false);
});

test("CPF ou CNPJ no mesmo campo do cliente", () => {
  assert.equal(mascaraDocumento("529982"), "529.982");
  assert.equal(mascaraDocumento("52998224725"), "529.982.247-25");
  assert.equal(mascaraDocumento("112223330001811"), "11.222.333/0001-81");
  assert.equal(mascaraDocumento("abc529"), "529");
  assert.equal(erroDocumento(""), null);
  assert.equal(erroDocumento("529.982.247-25"), null);
  assert.equal(erroDocumento("11.222.333/0001-81"), null);
  assert.equal(erroDocumento("529.982.247-24"), "Confira o CPF: algum número está errado.");
  assert.equal(erroDocumento("529.982"), "O CPF tem 11 números e o CNPJ tem 14. Confira o que foi digitado.");
});

test("CEP: se o ViaCEP não acha, tenta a BrasilAPI; sem nenhum, diz se o CEP não existe ou se faltou resposta", async () => {
  const { buscarCep, avisoDoCepQueFalhou } = await import("../src/lib/campos.ts");
  const original = globalThis.fetch;
  const responder = (mapa) => (globalThis.fetch = async (url) => {
    const r = mapa(String(url));
    if (r instanceof Error) throw r;
    return { ok: r.status === 200, status: r.status, json: async () => r.body };
  });
  try {
    responder((u) => (u.includes("viacep") ? { status: 200, body: { erro: "true" } }
      : { status: 200, body: { cep: "14060280", state: "SP", city: "Ribeirão Preto", neighborhood: "Vila Albertina", street: "Rua Rio Paramirim" } }));
    assert.deepEqual(await buscarCep("14060-280"), { rua: "Rua Rio Paramirim", bairro: "Vila Albertina", cidadeUf: "Ribeirão Preto/SP", cep: "14060-280" });

    responder((u) => (u.includes("viacep") ? { status: 200, body: { erro: "true" } } : { status: 404, body: {} }));
    assert.equal(await buscarCep("14062-280"), "nao-existe");

    responder(() => new Error("sem internet"));
    assert.equal(await buscarCep("14062-280"), "sem-resposta");

    responder((u) => (u.includes("viacep") ? new Error("fora do ar")
      : { status: 200, body: { cep: "14010000", state: "SP", city: "Ribeirão Preto", neighborhood: "Centro", street: "Rua General Osório" } }));
    assert.equal((await buscarCep("14010000")).bairro, "Centro");
  } finally {
    globalThis.fetch = original;
  }
  assert.equal(avisoDoCepQueFalhou("14062280", "nao-existe", true), "Não achei o CEP 14062-280. Confira os números ou escreva a rua e escolha o bairro abaixo.");
  assert.equal(avisoDoCepQueFalhou("14062280", "sem-resposta", false), "Não consegui buscar o CEP agora. Tente de novo ou escreva a rua e o bairro abaixo.");
});
