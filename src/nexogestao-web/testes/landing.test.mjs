// Testes da página inicial: ela só pode anunciar o que cada tipo de negócio recebe de verdade.
// Rodar: npm test
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { NICHOS_DA_LANDING, PERGUNTAS_FREQUENTES, PASSOS_PARA_COMECAR, TELAS_DO_SISTEMA, perfilDoParametro, linkDeCadastro } from "../src/lib/landing.ts";

// Mesmos módulos que o servidor liga em cada perfil (PerfisDeAcesso, em Shared/AdminMaster.cs).
const PERFIS = {
  Salao: ["Clientes", "Agenda", "Servicos", "Cobrancas", "Marketing", "Financeiro"],
  Loja: ["Clientes", "Produtos", "Vendas", "Cobrancas", "Marketing", "Interesses", "Financeiro"],
  Alimentacao: ["Clientes", "Produtos", "Vendas", "Comandas", "Cobrancas", "Marketing", "Financeiro"],
  ServicosGerais: ["Clientes", "Agenda", "Servicos", "Vendas", "Cobrancas", "Marketing", "Financeiro"],
};

const titulosDo = (perfil) => NICHOS_DA_LANDING.find((n) => n.perfil === perfil).recursos.map((r) => r.titulo);

test("os quatro tipos do cadastro aparecem em ordem alfabética, sem destaque para nenhum", () => {
  assert.deepEqual(
    NICHOS_DA_LANDING.map((n) => n.perfil),
    ["Alimentacao", "Loja", "Salao", "ServicosGerais"]
  );
});

test("todo recurso anunciado existe no tipo de negócio onde aparece", () => {
  for (const nicho of NICHOS_DA_LANDING) {
    assert.ok(nicho.recursos.length >= 4, `${nicho.perfil} tem poucos recursos`);
    for (const r of nicho.recursos) {
      assert.ok(PERFIS[nicho.perfil].includes(r.modulo), `${nicho.perfil} anuncia "${r.titulo}" mas não tem o módulo ${r.modulo}`);
    }
  }
});

test("o salão mostra agenda pelo link, avaliação por foto, cardápio e aniversariantes", () => {
  const salao = titulosDo("Salao").join(" | ");
  for (const palavra of ["Agenda online", "Avaliação por foto", "Tabela de serviços", "Aniversariantes", "horário vago"]) {
    assert.match(salao, new RegExp(palavra), palavra);
  }
});

test("recursos de um ramo não aparecem em outro", () => {
  // Aniversariantes é só do perfil Beleza; comandas e cardápio de comida, só de Alimentação; Story com link, só de Varejo.
  for (const nicho of NICHOS_DA_LANDING) {
    const texto = titulosDo(nicho.perfil).join(" | ");
    if (nicho.perfil !== "Salao") assert.doesNotMatch(texto, /Aniversariantes|Avaliação por foto/, nicho.perfil);
    if (nicho.perfil !== "Alimentacao") assert.doesNotMatch(texto, /Comandas|Imagem do cardápio/, nicho.perfil);
    if (nicho.perfil !== "Loja") assert.doesNotMatch(texto, /Story com link/, nicho.perfil);
    // Cardápio, comanda e comida são de lanchonete, bar e restaurante: o salão não pode parecer um bar.
    if (nicho.perfil !== "Alimentacao") {
      const tudo = [nicho.resumo, ...nicho.recursos.flatMap((r) => [r.titulo, r.texto])].join(" ");
      assert.doesNotMatch(tudo, /card[aá]pio|comanda|comida|bebida|lanche/i, nicho.perfil);
    }
  }
});

test("os textos usam palavras simples e frases curtas", () => {
  // Para qualquer pessoa entender: sem termos de sistema e sem frase comprida.
  const textos = [
    ...NICHOS_DA_LANDING.flatMap((n) => [n.resumo, ...n.recursos.map((r) => r.texto)]),
    ...PERGUNTAS_FREQUENTES.map((f) => f.resposta),
    ...PASSOS_PARA_COMECAR.map((p) => p.texto),
    ...TELAS_DO_SISTEMA.map((t) => t.texto),
  ];
  const termosDeSistema = /módulo|dashboard|login|interface|plataforma|funcionalidade|integra|bio\b|arte\b/i;
  for (const t of textos) {
    assert.doesNotMatch(t, termosDeSistema, t);
    for (const frase of t.split(/[.!?]\s+/)) {
      const palavras = frase.split(/\s+/).filter(Boolean).length;
      assert.ok(palavras <= 18, `frase comprida (${palavras} palavras): ${frase}`);
    }
  }
});

test("nenhum texto promete o que o sistema não faz", () => {
  const todosOsTextos = [
    ...NICHOS_DA_LANDING.flatMap((n) => [n.nome, n.publico, n.resumo, ...n.recursos.flatMap((r) => [r.titulo, r.texto])]),
    ...PERGUNTAS_FREQUENTES.flatMap((f) => [f.pergunta, f.resposta]),
    ...PASSOS_PARA_COMECAR.flatMap((p) => [p.titulo, p.texto]),
    readFileSync(new URL("../src/app/_landing/LandingPage.tsx", import.meta.url), "utf8"),
  ].join("\n");
  const proibidos = [
    /suporte humano/i, // não há equipe de suporte garantida
    /todos os módulos/i, // cada tipo vê só os seus módulos
    /cancele quando quiser|sem multa/i,
    /depoimento|clientes satisfeit|mais de \d+/i, // nada de prova social inventada
    /R\$\s?\d/, // preço só quando a dona confirmar
    /envi\w* (sozinh|automaticamente)/i, // WhatsApp: a dona confere e envia
  ];
  for (const regra of proibidos) assert.doesNotMatch(todosOsTextos, regra, String(regra));
});

test("a página apresenta todos os tipos com o mesmo peso, sem virar página só de salão", () => {
  const pagina = readFileSync(new URL("../src/app/_landing/LandingPage.tsx", import.meta.url), "utf8");
  // A abertura fala de todos os tipos e o botão principal não escolhe um tipo pela pessoa.
  const h1 = pagina.slice(pagina.indexOf("<h1"), pagina.indexOf("</h1>"));
  assert.doesNotMatch(h1, /sal[aã]o|sal[õo]es/i);
  assert.doesNotMatch(pagina, /linkDeCadastro\("Salao"\)/);
  assert.ok((pagina.match(/sal[aã]o|sal[õo]es/gi) ?? []).length <= 1, "salão aparece demais na página");
  // As telas do sistema e as abas por tipo leem das listas conferidas aqui.
  assert.match(pagina, /TELAS_DO_SISTEMA\.map/);
  assert.match(pagina, /<SeletorDeNicho/);
  // As abas abrem no primeiro tipo da lista, e não no salão.
  const seletor = readFileSync(new URL("../src/app/_landing/SeletorDeNicho.tsx", import.meta.url), "utf8");
  assert.doesNotMatch(seletor, /useState<PerfilDaLanding>\("Salao"\)/);
});

test("cada tela mostrada em 'Veja por dentro' existe nos tipos de negócio que ela cita", () => {
  assert.deepEqual(TELAS_DO_SISTEMA.map((t) => t.chave), ["caixa", "comandas", "agenda", "cobrancas", "relatorios"]);
  for (const t of TELAS_DO_SISTEMA) {
    assert.ok(t.perfis.length > 0, t.chave);
    for (const perfil of t.perfis) assert.ok(PERFIS[perfil].includes(t.modulo), `${t.titulo} não existe em ${perfil}`);
  }
  // Comanda é só de lanchonete, bar e restaurante.
  assert.deepEqual(TELAS_DO_SISTEMA.find((t) => t.chave === "comandas").perfis, ["Alimentacao"]);
});

test("a página usa as cores do sistema por dentro, sem fundo roxo forte", () => {
  const pagina = readFileSync(new URL("../src/app/_landing/LandingPage.tsx", import.meta.url), "utf8");
  const estilos = readFileSync(new URL("../src/app/_landing/estilos.ts", import.meta.url), "utf8");
  // Botões e cartões vêm dos mesmos tokens das telas de dentro (tema Claro).
  assert.match(estilos, /from "\.\.\/_suave\/tokens"/);
  assert.match(estilos, /SUAVE\.botaoPrimario/);
  // Lilás só em tons claros de fundo; nada de roxo forte nem verde no lugar do lilás.
  assert.doesNotMatch(pagina, /bg-violet-(5|6|7|8|9)00/);
  assert.doesNotMatch(pagina, /emerald/);
});

test("o endereço do cadastro já leva o tipo escolhido", () => {
  assert.equal(linkDeCadastro("Salao"), "/cadastro?tipo=salao");
  assert.equal(linkDeCadastro(), "/cadastro");
  for (const nicho of NICHOS_DA_LANDING) assert.equal(perfilDoParametro(nicho.parametro), nicho.perfil, nicho.parametro);
});

test("o cadastro entende o tipo escrito de vários jeitos e ignora o que não conhece", () => {
  assert.equal(perfilDoParametro("Salão"), "Salao");
  assert.equal(perfilDoParametro(" BELEZA "), "Salao");
  assert.equal(perfilDoParametro("alimentação"), "Alimentacao");
  assert.equal(perfilDoParametro("loja"), "Loja");
  assert.equal(perfilDoParametro("serviços"), "ServicosGerais");
  assert.equal(perfilDoParametro("admin"), null);
  assert.equal(perfilDoParametro(""), null);
  assert.equal(perfilDoParametro(null), null);
});
