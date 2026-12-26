// Pedido pelo site no navegador (Playwright), como o cliente da lanchonete faz no celular:
// - as 6 combinações de receber (comer aqui, retirar, entrega) e pagar (Pix agora, pagar na hora): o QR Code do Pix
//   só aparece em Pix agora, e nada vem marcado em "Como vai pagar?";
// - voltar da tela do pedido (setinha e voltar do celular) traz tudo como estava, e trocar Pix agora por pagar na mesa
//   muda o MESMO pedido e tira o QR;
// - recarregar a página não perde o carrinho;
// - a setinha de voltar do painel aparece e volta para a tela anterior.
// Precisa: API local (lib.mjs) e o site rodando em SITE (padrão http://localhost:3000), com `npm i` nesta pasta.
import { chromium } from "playwright";
import { req, check, contaComEmpresa, achados } from "./lib.mjs";

const SITE = process.env.SITE ?? "http://localhost:3000";
const L = await contaComEmpresa(1, "Lanchonete Pedido QA");
const P = `/api/empresas/${L.empresaId}`;
let r = await req("PUT", P + "/pix", { tipoChavePix: "Celular", chavePix: "(16) 99123-4567", nomeRecebedor: "Ana Lanches", cidadeRecebedor: "Ribeirão Preto" }, L.token);
check("loja salva a chave Pix", r.s === 200 && r.j.temPix, r);
r = await req("POST", P + "/produtos", { nome: "X-Burguer", categoria: "Lanches", preco: 20, custo: 8, estoque: 50, estoqueMinimo: 1 }, L.token);
check("produto cadastrado", r.s === 200 || r.s === 201, r);
r = await req("PUT", P + "/pedido-online", { ativo: true, aceitaNoLocal: true, aceitaRetirar: true, aceitaEntrega: true, aviso: null }, L.token);
check("pedido pelo site ligado", r.s === 200, r);

const comandasDoSite = async () => {
  const c = await req("GET", P + "/comandas", undefined, L.token);
  return Array.isArray(c.j) ? c.j.filter((x) => x.origem === "Site" || x.origem === 1 || x.Origem === 1) : [];
};

const navegador = await chromium.launch();
const celular = { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true };
const espera = (ms) => new Promise((ok) => setTimeout(ok, ms));
// Aparece em até 8 s?
const ve = (loc) => loc.first().waitFor({ state: "visible", timeout: 8000 }).then(() => true, () => false);

async function abrirCardapio(page) {
  await page.goto(`${SITE}/pedir/${L.empresaId}`, { waitUntil: "domcontentloaded", timeout: 30000 });
  await page.getByText("X-Burguer").first().waitFor({ timeout: 30000 });
}

const temQr = async (page) => {
  await page.getByText(/Pedido nº/).waitFor({ timeout: 20000 });
  await page.waitForTimeout(1500); // o QR é desenhado logo depois de abrir
  return (await page.locator('img[alt="QR Code do Pix"]').count()) > 0;
};

const MODOS = [
  { modo: "Comer aqui", naHora: "Pagar na mesa" },
  { modo: "Retirar no balcão", naHora: "Pagar no balcão" },
  { modo: "Entrega", naHora: "Pagar na entrega" },
];

// ---------- as 6 combinações ----------
let n = 0;
for (const m of MODOS)
  for (const pix of [true, false]) {
    const rotulo = `${m.modo} + ${pix ? "Pix agora" : m.naHora}`;
    const ctx = await navegador.newContext(celular);
    const page = await ctx.newPage();
    try {
      await abrirCardapio(page);
      await page.getByRole("button", { name: "Pôr um X-Burguer" }).click();
      await page.getByRole("button", { name: "Continuar" }).click();
      await page.getByText("Quase lá").waitFor({ timeout: 10000 });
      const marcados = await page.locator('button[aria-pressed="true"]').allInnerTexts();
      check(`${rotulo}: nada vem marcado em Como vai pagar`, !marcados.some((t) => /Pix agora|Pagar na/.test(t)), marcados);
      await page.locator("#nome").fill(`Cliente QA ${++n}`);
      await page.getByRole("button", { name: m.modo, exact: true }).click();
      if (m.modo === "Entrega") {
        // Desde 24/12 a entrega pede rua, número e bairro separados.
        await page.locator("#endereco").fill("Rua das Flores");
        await page.locator("#numero").fill("10");
        await page.locator("#bairro").fill("Centro");
        await page.locator("#celular").fill("16 99999-2222");
      }
      check(`${rotulo}: o pagar na hora tem o nome certo`, (await page.getByRole("button", { name: m.naHora, exact: true }).count()) === 1);
      await page.getByRole("button", { name: "Mandar pedido" }).click();
      check(`${rotulo}: sem escolher como pagar, pede para escolher`, await ve(page.getByText("Escolha como vai pagar.")));
      await page.getByRole("button", { name: pix ? "Pix agora" : m.naHora, exact: true }).click();
      await page.getByRole("button", { name: "Mandar pedido" }).click();
      await page.waitForURL(/\/pedido\//, { timeout: 20000 });
      const qr = await temQr(page);
      check(`${rotulo}: QR Code do Pix ${pix ? "aparece" : "não aparece"}`, qr === pix, { qr });
      const frase = pix ? "Pagamento: Pix agora" : `Pagamento: ${m.naHora.toLowerCase()}`;
      check(`${rotulo}: a página do pedido diz como vai pagar`, await ve(page.getByText(frase).first()), frase);
    } catch (e) {
      check(`${rotulo}: o caminho do pedido funcionou`, false, String(e).slice(0, 300));
    }
    await ctx.close();
  }
const depoisDas6 = (await comandasDoSite()).length;
check("as 6 combinações viraram 6 pedidos", depoisDas6 === 6, depoisDas6);

await espera(20000); // folga no limite de pedidos por minuto do site

// ---------- voltar e trocar Pix agora por pagar na mesa ----------
{
  const ctx = await navegador.newContext(celular);
  const page = await ctx.newPage();
  try {
    await abrirCardapio(page);
    await page.getByRole("button", { name: "Pôr um X-Burguer" }).click();
    await page.getByRole("button", { name: "Pôr um X-Burguer" }).click();
    await page.getByRole("button", { name: "Continuar" }).click();
    await page.locator("#nome").fill("João Volta");
    await page.getByRole("button", { name: "Comer aqui", exact: true }).click();
    await page.locator("#mesa").fill("4");
    await page.getByRole("button", { name: "Pix agora", exact: true }).click();
    await page.getByRole("button", { name: "Mandar pedido" }).click();
    await page.waitForURL(/\/pedido\//, { timeout: 20000 });
    const codigo = new URL(page.url()).pathname.split("/").pop();
    check("voltar: com Pix agora o QR aparece", await temQr(page));

    // Voltar do celular: o "Quase lá" volta com tudo como estava.
    await page.goBack();
    await page.waitForURL(/\/pedir\//, { timeout: 15000 });
    await page.getByText("Quase lá").waitFor({ timeout: 15000 });
    check("voltar do celular: o nome continua", (await page.locator("#nome").inputValue()) === "João Volta");
    check("voltar do celular: a mesa continua", (await page.locator("#mesa").inputValue()) === "4");
    check("voltar do celular: os 2 lanches continuam", await ve(page.getByText("2 itens")));
    check("voltar do celular: Pix agora continua marcado", (await page.getByRole("button", { name: "Pix agora", exact: true }).getAttribute("aria-pressed")) === "true");
    check("voltar do celular: avisa que está mudando o pedido", await ve(page.getByText(/Você está mudando o/)));

    // Troca para pagar na mesa e manda de novo: é o MESMO pedido e o QR some.
    await page.getByRole("button", { name: "Pagar na mesa", exact: true }).click();
    await page.getByRole("button", { name: "Mandar o pedido mudado" }).click();
    await page.waitForURL(/\/pedido\//, { timeout: 20000 });
    check("trocar para pagar na mesa: continua o mesmo pedido", new URL(page.url()).pathname.endsWith(codigo), page.url());
    check("trocar para pagar na mesa: o QR não aparece mais", !(await temQr(page)));
    check("trocar para pagar na mesa: não criou outro pedido", (await comandasDoSite()).length === depoisDas6 + 1);

    // Setinha "Mudar o pedido": volta, troca de novo para Pix agora e o QR volta.
    await page.getByRole("button", { name: "Mudar o pedido" }).click();
    await page.waitForURL(/\/pedir\//, { timeout: 15000 });
    await page.getByText("Quase lá").waitFor({ timeout: 15000 });
    check("setinha Mudar o pedido: pagar na mesa continua marcado", (await page.getByRole("button", { name: "Pagar na mesa", exact: true }).getAttribute("aria-pressed")) === "true");
    await page.getByRole("button", { name: "Pix agora", exact: true }).click();
    await page.getByRole("button", { name: "Mandar o pedido mudado" }).click();
    await page.waitForURL(/\/pedido\//, { timeout: 20000 });
    check("trocar de volta para Pix agora: o QR volta", await temQr(page));
    check("trocar de volta: ainda um pedido só", (await comandasDoSite()).length === depoisDas6 + 1);
  } catch (e) {
    check("voltar e trocar: o caminho funcionou", false, String(e).slice(0, 300));
  }
  await ctx.close();
}

// ---------- recarregar e voltar ao cardápio ----------
{
  const ctx = await navegador.newContext(celular);
  const page = await ctx.newPage();
  try {
    await abrirCardapio(page);
    await page.getByRole("button", { name: "Pôr um X-Burguer" }).click();
    await page.reload({ waitUntil: "domcontentloaded" });
    await page.getByText("X-Burguer").first().waitFor({ timeout: 30000 });
    check("recarregar: o lanche continua no carrinho", await ve(page.getByText("1 item")));
    check("recarregar: avisa que guardou", await ve(page.getByText("Guardamos o que você tinha escolhido.")));
    await page.getByRole("button", { name: "Continuar" }).click();
    await page.getByText("Quase lá").waitFor({ timeout: 10000 });
    await page.getByRole("button", { name: "Voltar ao cardápio" }).click();
    await page.getByText("Quase lá").waitFor({ state: "hidden", timeout: 10000 });
    check("setinha Voltar ao cardápio: fecha o Quase lá e fica no cardápio", page.url().includes(`/pedir/${L.empresaId}`) && !page.url().includes("etapa=dados"), page.url());
    await page.getByRole("button", { name: "Continuar" }).click();
    await page.getByText("Quase lá").waitFor({ timeout: 10000 });
    await page.goBack();
    await page.getByText("Quase lá").waitFor({ state: "hidden", timeout: 10000 });
    check("voltar do celular no Quase lá: volta ao cardápio sem sair do site", page.url().includes(`/pedir/${L.empresaId}`), page.url());
    await page.getByRole("button", { name: "Começar de novo" }).click();
    check("Começar de novo: esvazia o carrinho", (await page.getByRole("button", { name: "Continuar" }).count()) === 0);
  } catch (e) {
    check("recarregar e voltar: o caminho funcionou", false, String(e).slice(0, 300));
  }
  await ctx.close();
}

// ---------- setinha de voltar do painel ----------
{
  const ctx = await navegador.newContext({ viewport: { width: 1280, height: 900 } });
  await ctx.addInitScript(([t, id]) => {
    localStorage.setItem("nexo_token", t);
    localStorage.setItem("nexo_refresh_token", "");
    localStorage.setItem("nexo_empresa_id", String(id));
  }, [L.token, L.empresaId]);
  const page = await ctx.newPage();
  try {
    await page.goto(SITE + "/inicio", { waitUntil: "domcontentloaded", timeout: 30000 });
    await page.waitForTimeout(2500);
    check("painel: no Início não tem setinha", (await page.getByRole("button", { name: "Voltar para a tela anterior" }).count()) === 0);
    await page.goto(SITE + "/produtos", { waitUntil: "domcontentloaded", timeout: 30000 });
    await page.getByRole("button", { name: "Voltar para a tela anterior" }).waitFor({ timeout: 15000 });
    await page.getByRole("button", { name: "Voltar para a tela anterior" }).dispatchEvent("click");
    await page.waitForURL((u) => u.pathname === "/inicio", { timeout: 15000 });
    check("painel: a setinha de Produtos (aberto direto) leva ao Início", new URL(page.url()).pathname === "/inicio", page.url());
    await page.locator('a[href="/comandas"]').first().dispatchEvent("click");
    await page.waitForURL((u) => u.pathname === "/comandas", { timeout: 15000 });
    await page.locator('a[href="/produtos"]').first().dispatchEvent("click");
    await page.waitForURL((u) => u.pathname === "/produtos", { timeout: 15000 });
    await page.getByRole("button", { name: "Voltar para a tela anterior" }).dispatchEvent("click");
    await page.waitForURL((u) => u.pathname === "/comandas", { timeout: 15000 });
    check("painel: a setinha volta para a tela anterior (Comandas)", new URL(page.url()).pathname === "/comandas", page.url());
  } catch (e) {
    check("painel: a setinha de voltar funcionou", false, String(e).slice(0, 300));
  }
  await ctx.close();
}

await navegador.close();
console.log(achados.length ? `\n${achados.length} falha(s)` : "\nTudo certo");
