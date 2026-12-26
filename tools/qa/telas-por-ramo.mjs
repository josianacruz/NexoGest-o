// Cada ramo só mostra o que é dele: abre o site de verdade num navegador (Playwright), entra numa loja de cada ramo e
// confere, em cada tela do menu, que nenhum link ou botão leva a um módulo de outro ramo (ex.: "Agendar" numa loja de
// varejo, "Comandas" num salão). Faz o mesmo com a administradora no modo suporte com "Ver como a cliente" marcado.
// Também confere que digitar o endereço de uma tela de outro ramo volta para o Início.
// Precisa: API local (lib.mjs) e o site rodando em SITE (padrão http://localhost:3000), com `npm i` nesta pasta.
import { chromium } from "playwright";
import { API, req, check, contaComEmpresa, achados, tokenDaAdmin, novoIp } from "./lib.mjs";
import { MODULOS_MENU, ROTAS_DOS_MODULOS, moduloDaRota } from "../../src/nexogestao-web/src/lib/modulos.ts";

const SITE = process.env.SITE ?? "http://localhost:3000";
const RAMOS = [
  { tipo: 0, nome: "Loja Varejo QA" },
  { tipo: 1, nome: "Lanchonete QA" },
  { tipo: 2, nome: "Salão QA" },
  { tipo: 4, nome: "Serviços QA" },
];
// Palavras de botão/link que só fazem sentido num módulo. Só olha o que dá para clicar, não o texto corrido.
const PALAVRAS = {
  Agenda: /\b(Agendar|Agenda|Agendamentos?)\b/i,
  Servicos: /\bServiços?\b/i,
  Comandas: /\bComandas?\b/i,
  Interesses: /\bInteresses?\b/i,
  Produtos: /\b(Produtos|Novo produto)\b/i,
  Vendas: /\b(Nova venda|Vender)\b/i,
};
const TODOS = [...new Set(ROTAS_DOS_MODULOS.map((r) => r.modulo))];
// Telas onde aparecem os nomes de todos os ramos de propósito (escolher ou trocar o ramo): ali só os links contam.
const SO_LINKS = ["/configuracoes"];

// Abre a tela e espera ela assentar (algumas telas atualizam sozinhas a cada minuto, então não dá para esperar a
// rede parar de vez).
async function abrir(page, caminho) {
  await page.goto(SITE + caminho, { waitUntil: "domcontentloaded", timeout: 30000 });
  await page.waitForLoadState("networkidle", { timeout: 10000 }).catch(() => {});
  await page.waitForTimeout(1200);
}

async function conferirTela(page, caminho, proibidos, rotulo) {
  try {
    await abrir(page, caminho);
  } catch (e) {
    check(`${rotulo} ${caminho}: a tela abriu`, false, String(e).slice(0, 200));
    return;
  }
  const atual = new URL(page.url()).pathname;
  const itens = await page.$$eval("a[href], button, [role=button], [role=tab], [role=menuitem]", (els) =>
    els.filter((e) => e.offsetParent !== null || e.getClientRects().length > 0).map((e) => ({ href: e.getAttribute("href"), texto: (e.innerText || e.getAttribute("aria-label") || "").trim().slice(0, 80) })));
  const ruins = [];
  for (const it of itens) {
    if (it.href && it.href.startsWith("/")) {
      const m = moduloDaRota(it.href.split("?")[0]);
      if (m && proibidos.includes(m)) ruins.push(`link "${it.texto}" -> ${it.href} (${m})`);
    }
    if (!SO_LINKS.some((p) => atual.startsWith(p)))
      for (const m of proibidos) if (PALAVRAS[m]?.test(it.texto)) ruins.push(`botão "${it.texto}" (${m})`);
  }
  check(`${rotulo} ${atual}: nada de outro ramo`, ruins.length === 0, [...new Set(ruins)].slice(0, 8));
}

async function rodar(navegador, rotulo, token, empresaId, extras = {}) {
  const ctx = await navegador.newContext({ viewport: { width: 1280, height: 900 } });
  await ctx.addInitScript(([t, id, ex]) => {
    localStorage.setItem("nexo_token", t);
    localStorage.setItem("nexo_refresh_token", "");
    localStorage.setItem("nexo_empresa_id", String(id));
    for (const [k, v] of Object.entries(ex)) localStorage.setItem(k, v);
  }, [token, empresaId, extras]);
  // Cada pessoa do teste usa o sistema do seu próprio endereço, como na vida real. Sem isso o navegador inteiro do teste
  // sai do mesmo endereço (127.0.0.1) e esbarra no limite geral de 300 pedidos por minuto por endereço: a API passa a
  // responder "Muitas tentativas" (429), a tela não carrega a loja e a trava de porta não tem como mandar para o Início.
  // Era isso que fazia falhar, em um endereço diferente a cada vez, o "digitado à mão" do salão no modo suporte.
  const ipDaPessoa = novoIp();
  await ctx.route((u) => u.href.startsWith(API + "/"), (rota) =>
    rota.continue({ headers: { ...rota.request().headers(), "x-forwarded-for": ipDaPessoa } }));
  let barrados = 0;
  ctx.on("response", (r) => { if (r.status() === 429) barrados++; });
  const page = await ctx.newPage();
  const minhas = (await req("GET", "/api/empresas/minhas", undefined, token)).j;
  const e = minhas.find((x) => x.id === empresaId);
  const permitidos = e.modulosDaEmpresa;
  const proibidos = TODOS.filter((m) => !permitidos.includes(m));
  const telas = ["/inicio", ...MODULOS_MENU.filter((m) => permitidos.includes(m.chave)).map((m) => m.href), "/configuracoes"];
  for (const t of telas) await conferirTela(page, t, proibidos, rotulo);
  // Endereço de tela de outro ramo digitado à mão volta para o Início.
  for (const m of proibidos) {
    const rota = ROTAS_DOS_MODULOS.find((r) => r.modulo === m && !r.prefixo.startsWith("/marketing"))?.prefixo;
    if (!rota) continue;
    await abrir(page, rota).catch(() => {});
    await page.waitForURL((u) => u.pathname === "/inicio", { timeout: 8000 }).catch(() => {});
    const voltou = new URL(page.url()).pathname === "/inicio";
    const texto = voltou ? "" : ((await page.locator("main").first().innerText().catch(() => "")) || "").slice(0, 120);
    check(`${rotulo}: ${rota} (${m}) digitado à mão volta para o Início`, voltou, { url: page.url(), barrados, texto });
  }
  if (barrados) console.log(`aviso ${rotulo} ${barrados} pedido(s) da tela recusados por excesso (429)`);
  await ctx.close();
}

const navegador = await chromium.launch();
const adm = await tokenDaAdmin();
// Cada loja ganha um pouco de dado, porque muitos botões só aparecem em cartões de cliente, produto ou serviço
// (foi assim que o "Agendar" apareceu no cartão de cliente de uma loja de varejo).
async function semear(loja) {
  const P = `/api/empresas/${loja.empresaId}`;
  const mods = (await req("GET", "/api/empresas/minhas", undefined, loja.token)).j.find((x) => x.id === loja.empresaId).modulosDaEmpresa;
  await req("POST", P + "/clientes", { nome: "Carla Souza", telefone: "16 99999-1111" }, loja.token);
  if (mods.includes("Produtos")) await req("POST", P + "/produtos", { nome: "Produto Teste", preco: 10, custo: 5, estoque: 5, estoqueMinimo: 1 }, loja.token);
  if (mods.includes("Servicos")) await req("POST", P + "/servicos", { nome: "Serviço Teste", duracaoMinutos: 30, preco: 40 }, loja.token);
}

for (const r of RAMOS) {
  const loja = await contaComEmpresa(r.tipo, r.nome);
  await semear(loja);
  await rodar(navegador, `${r.nome}:`, loja.token, loja.empresaId);
  await rodar(navegador, `${r.nome} (suporte, ver como a cliente):`, adm, loja.empresaId, { nexo_admin_ver_como_cliente: "1" });
}
await navegador.close();
console.log(achados.length ? `\n${achados.length} falha(s)` : "\nTudo certo");
