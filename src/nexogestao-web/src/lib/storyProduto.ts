// Story de produto: cores da arte tiradas da própria foto, frase de Story e a mensagem que vai junto com o link.
// Tudo aqui é conta pura (sem tela), para poder ser testado.

export interface PaletaStory {
  fundo: string; // cor de fundo (escura, puxada da foto)
  fundoEscuro: string; // fim do degradê, ainda mais escuro
  destaque: string; // cor viva da foto: selo do preço e detalhes
  textoNoDestaque: string; // texto em cima do destaque (preto ou branco, o que ler melhor)
  texto: string;
  textoSuave: string;
}

export const PALETA_STORY_PADRAO: PaletaStory = {
  fundo: "#2a2250",
  fundoEscuro: "#120f24",
  destaque: "#c4b5fd",
  textoNoDestaque: "#1a1530",
  texto: "#ffffff",
  textoSuave: "rgba(255,255,255,0.8)",
};

type Rgb = [number, number, number];

export function hexParaRgb(hex: string): Rgb {
  const h = hex.replace("#", "");
  const cheio = h.length === 3 ? h.split("").map((c) => c + c).join("") : h;
  return [0, 2, 4].map((i) => parseInt(cheio.slice(i, i + 2), 16)) as Rgb;
}

export function rgbParaHex([r, g, b]: Rgb): string {
  return "#" + [r, g, b].map((v) => Math.round(Math.max(0, Math.min(255, v))).toString(16).padStart(2, "0")).join("");
}

// Mistura duas cores: t = 0 fica a primeira, t = 1 fica a segunda.
export function misturar(a: string, b: string, t: number): string {
  const x = hexParaRgb(a);
  const y = hexParaRgb(b);
  return rgbParaHex([0, 1, 2].map((i) => x[i] + (y[i] - x[i]) * t) as Rgb);
}

// Brilho percebido da cor, de 0 (preto) a 1 (branco), pela conta oficial de acessibilidade (WCAG).
export function luminancia(hex: string): number {
  const [r, g, b] = hexParaRgb(hex).map((v) => {
    const c = v / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

// Quanto uma cor "aparece" sobre a outra: 1 = nada, 21 = preto no branco. Texto pede pelo menos 4,5.
export function contraste(a: string, b: string): number {
  const [claro, escuro] = [luminancia(a), luminancia(b)].sort((p, q) => q - p);
  return (claro + 0.05) / (escuro + 0.05);
}

function saturacaoELuz([r, g, b]: Rgb): { s: number; l: number } {
  const max = Math.max(r, g, b) / 255;
  const min = Math.min(r, g, b) / 255;
  const l = (max + min) / 2;
  const s = max === min ? 0 : (max - min) / (1 - Math.abs(2 * l - 1));
  return { s, l };
}

// Lê os pixels de uma foto pequena (RGBA, como o canvas entrega) e acha duas cores:
// a escura que mais aparece (vira o fundo) e a mais viva (vira o destaque).
// Funciona como separar as balas de um pote por cor e contar qual montinho é maior.
export function coresDosPixels(pixels: ArrayLike<number>): { escura: string | null; viva: string | null } {
  const montes = new Map<number, { soma: Rgb; n: number }>();
  for (let i = 0; i + 3 < pixels.length; i += 4) {
    if (pixels[i + 3] < 128) continue; // parte transparente
    const r = pixels[i];
    const g = pixels[i + 1];
    const b = pixels[i + 2];
    const chave = ((r >> 4) << 8) | ((g >> 4) << 4) | (b >> 4);
    const m = montes.get(chave) ?? { soma: [0, 0, 0] as Rgb, n: 0 };
    m.soma[0] += r;
    m.soma[1] += g;
    m.soma[2] += b;
    m.n++;
    montes.set(chave, m);
  }
  let escura: { cor: Rgb; peso: number } | null = null;
  let viva: { cor: Rgb; peso: number } | null = null;
  let qualquer: { cor: Rgb; peso: number } | null = null;
  for (const { soma, n } of montes.values()) {
    const cor = soma.map((v) => v / n) as Rgb;
    const { s, l } = saturacaoELuz(cor);
    if (!qualquer || n > qualquer.peso) qualquer = { cor, peso: n };
    // escura: a que mais aparece entre as escuras; um pouco de cor ganha de cinza puro
    const pesoEscura = n * (0.6 + s);
    if (l < 0.4 && (!escura || pesoEscura > escura.peso)) escura = { cor, peso: pesoEscura };
    // viva: com cor de verdade e nem muito escura nem estourada
    const pesoViva = n * s * s;
    if (s > 0.3 && l > 0.25 && l < 0.85 && (!viva || pesoViva > viva.peso)) viva = { cor, peso: pesoViva };
  }
  const base = escura ?? qualquer;
  return { escura: base ? rgbParaHex(base.cor) : null, viva: viva ? rgbParaHex(viva.cor) : null };
}

// Monta a paleta da arte a partir das cores da foto, garantindo que o texto sempre dê para ler.
export function paletaDoStory(cores: { escura?: string | null; viva?: string | null }): PaletaStory {
  if (!cores.escura && !cores.viva) return PALETA_STORY_PADRAO;

  // Fundo: a cor escura da foto. Se a foto for clara, escurece até o texto branco ler bem.
  let fundo = cores.escura ?? misturar(cores.viva!, "#000000", 0.6);
  for (let i = 0; i < 12 && contraste("#ffffff", fundo) < 7; i++) fundo = misturar(fundo, "#000000", 0.2);
  const fundoEscuro = misturar(fundo, "#000000", 0.55);

  // Destaque: a cor viva da foto. Sem cor viva (foto em tons de cinza), usa o fundo bem clareado.
  let destaque = cores.viva ?? misturar(fundo, "#ffffff", 0.75);
  for (let i = 0; i < 12 && contraste(destaque, fundo) < 3; i++) destaque = misturar(destaque, "#ffffff", 0.2);

  const textoNoDestaque = contraste("#ffffff", destaque) >= contraste("#141414", destaque) ? "#ffffff" : "#141414";

  return { fundo, fundoEscuro, destaque, textoNoDestaque, texto: "#ffffff", textoSuave: "rgba(255,255,255,0.8)" };
}

// Frase da arte: chama para o adesivo de link que a pessoa coloca embaixo, no Story.
export const FRASE_DO_STORY = "Gostou? Toque no link abaixo e garanta o seu";

export const precoBr = (v: number) => v.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

// Endereço público do produto (a página de "tenho interesse").
// Link curto e legível: /p/mini-jesus-92a29738 (o nome é enfeite; só os 8 caracteres do fim contam).
// Os links antigos (/interesse/<código inteiro>) continuam abrindo.
export function linkDoProduto(origem: string, token: string, nome?: string): string {
  const base = origem.replace(/\/$/, "");
  const nomeNoLink = (nome ?? "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 30)
    .replace(/-+$/, "");
  const codigo = token.slice(0, 8);
  return `${base}/p/${nomeNoLink ? `${nomeNoLink}-` : ""}${codigo}`;
}

// Texto que vai junto com a imagem e no WhatsApp: com o link no fim, para virar clicável.
export function mensagemDoProduto(nome: string, preco: number, link: string, precos?: PrecoDaArte[]): string {
  const valor = precos && (precos.length > 1 || precos[0]?.quantidade > 1) ? textoDosPrecos(precos) : `por ${precoBr(preco)}`;
  return `✨ ${nome.trim()} ${valor}\nGostou? Toque no link e garanta o seu:\n${link}`;
}

// Preços que aparecem na arte: só o de 1 unidade, ou também o "2 por R$ 25" (preço por quantidade).
export interface PrecoDaArte {
  quantidade: number;
  preco: number;
}

/** Lista de preços da arte a partir do preço e das faixas. "todos" mostra todos; um número mostra só aquela quantidade. */
export function precosDaArte(preco: number, faixas: PrecoDaArte[] | null | undefined, escolha: "todos" | number): PrecoDaArte[] {
  const todos = [{ quantidade: 1, preco }, ...[...(faixas ?? [])].filter((f) => f.quantidade >= 2).sort((a, b) => a.quantidade - b.quantidade)];
  if (escolha === "todos") return todos;
  const escolhido = todos.find((f) => f.quantidade === escolha);
  return [escolhido ?? todos[0]];
}

/** "1 por R$ 15,00 · 2 por R$ 25,00" */
export const textoDosPrecos = (precos: PrecoDaArte[]) => precos.map((p) => `${p.quantidade} por ${precoBr(p.preco)}`).join(" · ");

export const linkDoWhatsApp = (mensagem: string) => `https://wa.me/?text=${encodeURIComponent(mensagem)}`;

// Nome do produto encolhe quando é comprido, para caber em até duas linhas na arte.
// Faixas do Story que o Instagram e o Status do WhatsApp cobrem com os botões (em cima: fechar, música, texto;
// embaixo: legenda, "Editar com IA", enviar). Na arte de 360x640, nada importante entra nelas.
export const MARGEM_SEGURA_STORY = { topo: 92, base: 112 };

// Lado da foto no Story do produto: encolhe quando tem frase, nome comprido ou muitos preços,
// para o texto todo caber entre as margens seguras.
export function ladoDaFotoDoProduto(d: { nome: string; detalhe?: string | null; linhasDePreco: number }): number {
  let lado = 236;
  const detalhe = (d.detalhe ?? "").trim();
  if (detalhe) lado -= detalhe.length > 38 ? 40 : 22;
  if (d.nome.trim().length > 14) lado -= 34;
  if (d.linhasDePreco > 2) lado -= 30;
  return Math.max(150, lado);
}

export function tamanhoDoNome(nome: string): number {
  const n = nome.trim().length;
  return n > 40 ? 26 : n > 24 ? 32 : 40;
}

// ---------- Arte de promoção (post quadrado e Story/Status) ----------
// Cores chamativas tiradas da foto, ofertas do tipo "2 por R$ 25" e exemplos que seguem o ramo da loja.

export interface PaletaPromocao {
  fundo: string; // cor viva da foto, firme o bastante para o texto branco
  fundoEscuro: string; // fim do degradê
  preco: string; // selo do preço: claro e chamativo
  textoNoPreco: string;
  faixa: string; // faixa da frase ("Só hoje!"): amarelo de oferta
  textoNaFaixa: string;
  texto: string;
  textoSuave: string;
}

export const PALETA_PROMOCAO_PADRAO: PaletaPromocao = {
  fundo: "#6d28d9",
  fundoEscuro: "#2e1065",
  preco: "#ffffff",
  textoNoPreco: "#3b0764",
  faixa: "#ffd43b",
  textoNaFaixa: "#1f1300",
  texto: "#ffffff",
  textoSuave: "rgba(255,255,255,0.85)",
};

const melhorTexto = (cor: string) => (contraste("#ffffff", cor) >= contraste("#141414", cor) ? "#ffffff" : "#141414");

// Diferente do Story (fundo escuro e calmo), a promoção usa a cor VIVA da foto no fundo: chama mais atenção.
export function paletaDaPromocao(cores: { escura?: string | null; viva?: string | null }): PaletaPromocao {
  if (!cores.escura && !cores.viva) return PALETA_PROMOCAO_PADRAO;
  let fundo = cores.viva ?? cores.escura!;
  // Escurece só o necessário para o nome em branco ler bem (sem apagar a cor).
  for (let i = 0; i < 14 && contraste("#ffffff", fundo) < 4.5; i++) fundo = misturar(fundo, "#000000", 0.12);
  const fundoEscuro = misturar(cores.escura && cores.viva ? cores.escura : fundo, "#000000", 0.45);

  // Selo do preço: um tom bem claro da própria cor, para o preço "saltar" do fundo.
  let preco = misturar(fundo, "#ffffff", 0.88);
  for (let i = 0; i < 6 && contraste(preco, fundo) < 4; i++) preco = misturar(preco, "#ffffff", 0.5);

  // Faixa amarela de oferta; se o fundo já for amarelado, vira branca para não sumir.
  const faixa = contraste("#ffd43b", fundo) >= 3 ? "#ffd43b" : "#ffffff";

  return {
    fundo,
    fundoEscuro,
    preco,
    textoNoPreco: contraste(fundoEscuro, preco) >= 4.5 ? fundoEscuro : melhorTexto(preco),
    faixa,
    textoNaFaixa: "#1f1300",
    texto: "#ffffff",
    textoSuave: "rgba(255,255,255,0.85)",
  };
}

export interface Oferta {
  quantidade: number;
  preco: number;
}

// "2 por R$ 25,00"
export const textoDaOferta = (o: Oferta) => `${o.quantidade} por ${precoBr(o.preco)}`;

// Só entram ofertas completas e que valem a pena (mais de 1 unidade e preço maior que zero), sem repetir quantidade.
export function ofertasValidas(ofertas: { quantidade: number | null; preco: number | null }[]): Oferta[] {
  const vistas = new Set<number>();
  const saida: Oferta[] = [];
  for (const o of ofertas) {
    if (!o.quantidade || !Number.isInteger(o.quantidade) || o.quantidade < 2 || !o.preco || o.preco <= 0) continue;
    if (vistas.has(o.quantidade)) continue;
    vistas.add(o.quantidade);
    saida.push({ quantidade: o.quantidade, preco: o.preco });
  }
  return saida.sort((a, b) => a.quantidade - b.quantidade).slice(0, 3);
}

// Texto que vai junto com a imagem (e no WhatsApp). O link, se houver, fica no fim para virar clicável.
export function mensagemDaPromocao(d: { nome: string; preco: number; frase?: string; ofertas?: Oferta[]; link?: string | null }): string {
  const linhas = [`${d.frase?.trim() ? `${d.frase.trim()} ` : ""}✨ ${d.nome.trim()} por ${precoBr(d.preco)}`];
  for (const o of d.ofertas ?? []) linhas.push(`Leve ${textoDaOferta(o)}`);
  if (d.link) linhas.push(`Garanta o seu pelo link:\n${d.link}`);
  return linhas.join("\n");
}

export type NichoDaLoja = "Alimentos" | "Moda" | "BelezaServicos" | "Outros";

// Exemplos dos campos de acordo com o ramo: loja de presentes não vê "X-Bacon".
export function exemplosDaPromocao(nicho: NichoDaLoja | string | undefined, vendeProdutos: boolean): { nome: string; descricao: string } {
  if (!vendeProdutos) return { nome: "Ex.: Corte de cabelo", descricao: "Ex.: Corte + escova" };
  switch (nicho) {
    case "Alimentos":
      return { nome: "Ex.: X-Bacon", descricao: "Ex.: Pão, carne, bacon e queijo" };
    case "Moda":
      return { nome: "Ex.: Vestido midi floral", descricao: "Ex.: Tamanhos P ao G" };
    case "BelezaServicos":
      return { nome: "Ex.: Kit hidratação", descricao: "Ex.: Shampoo + máscara" };
    default:
      return { nome: "Ex.: Kit presente", descricao: "Ex.: Caneca + chocolate + cartão" };
  }
}

export const FRASES_DE_PROMOCAO = ["Só hoje!", "Oferta especial", "Últimas unidades", "Presente perfeito", "Leve mais, pague menos"];

// Tamanho da letra do nome: encolhe quando é comprido, para caber em duas linhas.
export function tamanhoDoNomePromo(nome: string, formato: "quadrado" | "story"): number {
  const n = nome.trim().length;
  if (formato === "story") return n > 30 ? 28 : n > 16 ? 36 : 42;
  return n > 24 ? 22 : n > 12 ? 27 : 34;
}

// Tamanho da foto no Story: encolhe quando a arte tem mais coisa (nome em duas linhas, descrição, ofertas),
// para tudo caber e sobrar o espaço do adesivo de link embaixo.
export function ladoDaFotoNoStory(d: { nome: string; descricao?: string; ofertas: number }): number {
  // O conteúdo mora só entre as margens seguras (MARGEM_SEGURA_STORY), então a foto é um pouco menor que antes.
  let lado = 196;
  if (d.nome.trim().length > 16) lado -= 30;
  if (d.descricao?.trim()) lado -= 22;
  if (d.ofertas > 0) lado -= d.ofertas > 2 ? 56 : 30;
  return Math.max(124, lado);
}

// ---------- Página do link (quando a cliente toca no link do Story) ----------

// Mensagem que já vai escrita quando a cliente toca em "Quero o meu pelo WhatsApp", com a opção que ela escolheu.
export function mensagemDeInteresse(nome: string, opcao: { quantidade: number; preco: number }, pagaComPix = false): string {
  const item = nome.trim();
  const qual = opcao.quantidade > 1 ? `${opcao.quantidade} ${item} por ${precoBr(opcao.preco)}` : `o ${item} (${precoBr(opcao.preco)})`;
  if (pagaComPix) return `Oi! Vi no seu Story e quero ${qual}. Vou pagar pelo Pix de ${precoBr(opcao.preco)} e te mando o comprovante aqui.`;
  return `Oi! Vi no seu Story e quero ${qual}. Ainda tem?`;
}

// Opções que a cliente escolhe na página do link: 1 unidade pelo preço normal e cada oferta ("2 por R$ 25").
export function opcoesDeCompra(preco: number, faixas?: { quantidade: number; preco: number }[] | null) {
  const extras = (faixas ?? []).filter((f) => f.quantidade >= 2 && f.preco > 0).sort((a, b) => a.quantidade - b.quantidade);
  return [{ quantidade: 1, preco }, ...extras];
}
