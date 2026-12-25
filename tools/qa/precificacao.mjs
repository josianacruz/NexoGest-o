// Precificação no cadastro de produto, no navegador de verdade (Playwright), num celular (iPhone, 390 de largura).
// Confere: no Comércio (varejo e depósito), custo, markup e venda ficam ligados e o resumo mostra margem e lucro;
// custo R$ 10,45 e venda R$ 20,00 dá markup 91,4%, margem 47,8% e lucro R$ 9,55; markup recalcula a venda;
// venda abaixo do custo fica vermelha; custo zero mostra 0%; o combo soma o custo dos itens; nada passa da largura
// do celular. Na lanchonete (outro ramo), o cadastro continua como antes, sem o campo de markup.
// Com QA_PRINTS, guarda os prints nessa pasta (e, com QA_PRINTS_NO_REGISTRO=1, também no registro).
// Precisa: API local (lib.mjs) e o site rodando em SITE (padrão http://localhost:3000), com `npm i` nesta pasta.
import { mkdirSync } from "node:fs";
import { chromium } from "playwright";
import { req, check, contaComEmpresa, achados } from "./lib.mjs";

const SITE = process.env.SITE ?? "http://localhost:3000";
const PRINTS = process.env.QA_PRINTS;
if (PRINTS) mkdirSync(PRINTS, { recursive: true });

const loja = await contaComEmpresa(0, "Varejo Preço QA");
const P = `/api/empresas/${loja.empresaId}`;
const criar = async (corpo) => (await req("POST", P + "/produtos", { categoria: "Teste", estoqueMinimo: 0, ...corpo }, loja.token)).j;
const jesus = await criar({ nome: "Jesus QA", preco: 15, custo: 4.99, estoque: 10 });
const saquinho = await criar({ nome: "Saquinho QA", preco: 3, custo: 2.5, estoque: 10 });
const kit = await criar({ nome: "Kit QA", preco: 25, custo: 0, estoque: 0, itensCombo: [{ produtoId: jesus.id, quantidade: 2 }, { produtoId: saquinho.id, quantidade: 1 }] });
check("produtos e combo criados", [jesus, saquinho, kit].every((x) => x?.id > 0), [jesus, saquinho, kit]);
// Reforma tributária (IBS/CBS): os dois códigos novos ficam guardados no produto.
const cerveja = await criar({ nome: "Cerveja QA", preco: 5, custo: 3, estoque: 1, cstIbsCbs: "000", cClassTrib: "000001" });
const naLista = (await req("GET", P + "/produtos", undefined, loja.token)).j.find((x) => x.id === cerveja?.id);
check("reforma: CST-IBS/CBS e cClassTrib gravados no produto", naLista?.cstIbsCbs === "000" && naLista?.cClassTrib === "000001", naLista);
const errado = await req("POST", P + "/produtos", { nome: "Errado QA", preco: 5, custo: 3, estoque: 1, estoqueMinimo: 0, cClassTrib: "12" }, loja.token);
check("reforma: cClassTrib com tamanho errado é recusado", errado.s === 400, errado);

const outra = await contaComEmpresa(1, "Lanchonete Preço QA");

const navegador = await chromium.launch();
const IPHONE = { width: 390, height: 844 };

async function abrirProdutos(conta) {
  const ctx = await navegador.newContext({ viewport: IPHONE, hasTouch: true, isMobile: true, deviceScaleFactor: 2 });
  await ctx.addInitScript(([t, id]) => {
    localStorage.setItem("nexo_token", t);
    localStorage.setItem("nexo_refresh_token", "");
    localStorage.setItem("nexo_empresa_id", String(id));
    localStorage.setItem(`nexo_tour_visto_${id}`, "1");
  }, [conta.token, conta.empresaId]);
  const page = await ctx.newPage();
  page.on("pageerror", (e) => console.log("ERRO NA PÁGINA:", String(e).slice(0, 400)));
  await page.goto(SITE + "/produtos", { waitUntil: "domcontentloaded", timeout: 30000 });
  await page.waitForLoadState("networkidle", { timeout: 15000 }).catch(() => {});
  await page.waitForTimeout(1500);
  return { ctx, page };
}

async function print(page, nome) {
  if (!PRINTS) return;
  await page.locator('[role="status"]').first().scrollIntoViewIfNeeded().catch(() => {});
  await page.evaluate(() => window.scrollBy(0, 0));
  const img = await page.screenshot({ path: `${PRINTS}/${nome}.jpg`, type: "jpeg", quality: 75, fullPage: false });
  if (process.env.QA_PRINTS_NO_REGISTRO === "1") console.log(`PRINT ${nome}.jpg ${img.toString("base64")}`);
}
async function contarTela(page, rotulo) {
  const texto = await page.locator("body").innerText().catch(() => "(sem tela)");
  console.log(`TELA ${rotulo}: ${texto.replace(/\s+/g, " ").slice(0, 600)}`);
}
const resumo = (page) => page.locator('[role="status"]', { hasText: "Margem real" }).first();
const cabeNoCelular = (page) => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1);
// Digita como a pessoa: apaga e escreve, para o React ver cada mudança.
async function digitar(page, seletor, valor) {
  const campo = page.locator(seletor);
  await campo.fill("");
  await campo.fill(valor);
  await page.waitForTimeout(150);
}

// ── Varejo: produto novo ─────────────────────────────────────────────────────
{
  const { ctx, page } = await abrirProdutos(loja);
  await page.getByRole("button", { name: /Novo produto/ }).first().click();
  const temCampos = await page.locator("#preco-markup").waitFor({ timeout: 15000 }).then(() => true).catch(() => false);
  check("varejo: o cadastro mostra Custo, Markup e Venda", temCampos, null);
  if (!temCampos) await contarTela(page, "varejo novo");
  if (temCampos) {
    await page.locator('input[required]').first().fill("Produto Preço QA").catch(() => {});
    await digitar(page, "#preco-custo", "10.45");
    await digitar(page, "#preco-venda", "20");
    const t1 = await resumo(page).innerText();
    check("custo 10,45 e venda 20,00: margem 47,8% e lucro R$ 9,55", t1.includes("Margem real: 47,8% | Lucro: R$ 9,55"), t1);
    check("mudar a venda calcula o markup (91,4%)", (await page.locator("#preco-markup").inputValue()) === "91.4", await page.locator("#preco-markup").inputValue());
    check("reforma: campos CST-IBS/CBS e cClassTrib no cadastro", (await page.locator("#produto-cst-ibs-cbs").count()) === 1 && (await page.locator("#produto-cclasstrib").count()) === 1, null);
    check("tem a explicação de markup e margem", t1.includes("Markup = acréscimo sobre o custo. Margem = o que sobra da venda."), t1);
    check("celular: nada passa da largura da tela", await cabeNoCelular(page), null);
    await print(page, "1-varejo-custo-markup-venda");

    await digitar(page, "#preco-markup", "50");
    check("mudar o markup recalcula a venda (R$ 15,68)", (await page.locator("#preco-venda").inputValue()) === "15.68", await page.locator("#preco-venda").inputValue());
    await digitar(page, "#preco-custo", "12");
    check("mudar o custo com markup recalcula a venda (R$ 18,00)", (await page.locator("#preco-venda").inputValue()) === "18.00", await page.locator("#preco-venda").inputValue());

    await digitar(page, "#preco-venda", "8");
    const t2 = await resumo(page).innerText();
    const vermelho = await resumo(page).evaluate((el) => /bg-red-50/.test(el.className));
    check("venda abaixo do custo: resumo vermelho com aviso de prejuízo", vermelho && t2.includes("Prejuízo"), t2);
    await print(page, "2-varejo-prejuizo");

    await digitar(page, "#preco-custo", "0");
    const t3 = await resumo(page).innerText();
    check("custo zero: margem 0% e lucro R$ 0,00, sem dividir por zero", t3.includes("Margem real: 0,0% | Lucro: R$ 0,00") && t3.includes("Coloque o custo"), t3);
    check("custo zero: a venda digitada não some", (await page.locator("#preco-venda").inputValue()) === "8", await page.locator("#preco-venda").inputValue());
  }
  await ctx.close();
}

// ── Varejo: combo soma o custo dos itens ─────────────────────────────────────
{
  const { ctx, page } = await abrirProdutos(loja);
  const linha = page.locator("tr", { hasText: "Kit QA" }).first();
  const achou = await linha.getByRole("button", { name: "Editar" }).click({ timeout: 15000 }).then(() => true).catch(() => false);
  check("combo: abre a edição do Kit QA", achou, null);
  if (!achou) await contarTela(page, "lista varejo");
  if (achou) {
    await page.locator("#preco-custo").waitFor({ timeout: 15000 }).catch(() => {});
    check("combo: custo é a soma dos itens (2 × 4,99 + 2,50 = 12,48)", (await page.locator("#preco-custo").inputValue()) === "12.48", await page.locator("#preco-custo").inputValue());
    check("combo: o custo fica travado", await page.locator("#preco-custo").evaluate((el) => el.readOnly), null);
    const t = await resumo(page).innerText();
    check("combo: margem 50,1% e lucro R$ 12,52 com venda de R$ 25", t.includes("Margem real: 50,1% | Lucro: R$ 12,52"), t);
    await digitar(page, "#preco-markup", "100");
    check("combo: markup 100% põe a venda em R$ 24,96", (await page.locator("#preco-venda").inputValue()) === "24.96", await page.locator("#preco-venda").inputValue());
    await digitar(page, "#preco-venda", "25");
    check("celular: o combo cabe na largura da tela", await cabeNoCelular(page), null);
    await print(page, "3-varejo-combo");
  }
  await ctx.close();
}

// ── Lanchonete: continua como antes ──────────────────────────────────────────
{
  const { ctx, page } = await abrirProdutos(outra);
  await page.getByRole("button", { name: /Novo produto/ }).first().click().catch(() => {});
  await page.waitForTimeout(1500);
  const abriu = (await page.locator("#produto-ncm").count()) === 1;
  check("lanchonete: o cadastro abriu", abriu, null);
  if (!abriu) await contarTela(page, "lanchonete novo");
  check("lanchonete: sem campo de markup nem resumo de margem", (await page.locator("#preco-markup").count()) === 0 && (await page.getByText("Margem real").count()) === 0, null);
  check("lanchonete: sem os campos da reforma", (await page.locator("#produto-cst-ibs-cbs").count()) === 0, null);
  await ctx.close();
}

await navegador.close();
console.log(achados.length ? `\n${achados.length} falha(s)` : "\nTudo certo");
