// Pedido pelo site da lanchonete, restaurante ou bar. A tela só guarda quantidades e escolhas:
// o preço, o total e o Pix quem calcula é o servidor.

export const MAXIMO_POR_ITEM = 20;

export type Modo = "NoLocal" | "Retirar" | "Entrega";

export const NOMES_DOS_MODOS: Record<Modo, string> = {
  NoLocal: "Comer aqui",
  Retirar: "Retirar no balcão",
  Entrega: "Entrega",
};

export interface ItemCardapio {
  id: number;
  nome: string;
  preco: number;
  categoria: string | null;
  fotoUrl: string | null;
  faixasPreco?: { quantidade: number; preco: number }[]; // "2 por R$ 25" (a conta fica com quem chama, ver combos.ts)
  descricao?: string | null; // frase curta embaixo do nome (ou os ingredientes, na comida; no kit, o que vem dentro)
  kit?: boolean; // combo com preço único (ex.: whisky + energético + gelo)
  escolheGelada?: boolean; // depósito: o cliente escolhe gelada ou natural
}

// Bebida do depósito: gelada (true) ou natural (false), por produto. Sem escolha, vai gelada.
export type Geladas = Record<number, boolean>;
export const estaGelada = (geladas: Geladas | undefined, produtoId: number) => geladas?.[produtoId] !== false;

export interface CardapioOnline {
  loja: { nome: string; whatsApp: string | null };
  aviso: string | null;
  corCardapio?: string | null; // cor escolhida pela dona; sem cor, o cardápio sugere pela foto do produto
  linkDaLoja?: string | null; // nome da loja no endereço (site/deposito-mg); versão antiga da API não manda
  deposito?: boolean; // depósito de bebidas: sem "comer aqui", com troco e palavras de bebida
  modos: { noLocal: boolean; retirar: boolean; entrega: boolean };
  temPix: boolean;
  itens: ItemCardapio[];
  // Versão antiga da API não manda: sem horário (sempre aberta), sem taxa, sem mínimo e sem pedir a idade.
  aberta?: boolean;
  quandoAbre?: string | null; // "Abre hoje às 18:00."
  confirmarIdade?: boolean;
  entrega?: RegrasDaEntrega | null;
  tempoEntrega?: TempoDeEntrega | null; // "30 a 45 min" (versão antiga da API não manda)
  fidelidade?: { pedidos: number; desconto: number } | null; // "a cada 10 pedidos, ganhe R$ 10"
}

export interface TempoDeEntrega {
  min: number;
  max: number;
}

export const textoDoTempo = (t: TempoDeEntrega) => (t.min === t.max ? `${t.min} min` : `${t.min} a ${t.max} min`);

// Previsão de chegada: a hora do pedido mais o tempo da loja. Ex.: "entre 20:10 e 20:25".
export function previsaoDeChegada(pedidoEm: string | Date, t: TempoDeEntrega): { de: Date; ate: Date } {
  const base = new Date(pedidoEm).getTime();
  return { de: new Date(base + t.min * 60_000), ate: new Date(base + t.max * 60_000) };
}

export interface TaxaDoBairro {
  bairro: string;
  taxa: number;
}

export interface RegrasDaEntrega {
  pedidoMinimo?: number | null;
  bairros: TaxaDoBairro[];
  taxaOutrosBairros?: number | null; // com lista: null = não entrega fora; sem lista: taxa única (null = sem taxa)
}

// Igual ao servidor: sem diferença de maiúscula nem de acento.
export const mesmoBairro = (a: string, b: string) =>
  a.trim().localeCompare(b.trim(), "pt-BR", { sensitivity: "base" }) === 0;

// Taxa da entrega para o bairro do cliente. null = a loja não entrega nesse bairro; undefined = ainda não escolheu.
export function taxaDaEntrega(regras: RegrasDaEntrega | null | undefined, bairro: string): number | null | undefined {
  if (!regras) return 0;
  if (regras.bairros.length === 0) return regras.taxaOutrosBairros ?? 0;
  if (!bairro.trim()) return undefined;
  const achado = regras.bairros.find((b) => mesmoBairro(b.bairro, bairro));
  if (achado) return achado.taxa;
  return regras.taxaOutrosBairros ?? null;
}

// Quanto falta para o pedido mínimo da entrega (0 = já passou). O mínimo conta só os itens.
export function faltaParaOMinimo(regras: RegrasDaEntrega | null | undefined, valorDosItens: number): number {
  const minimo = regras?.pedidoMinimo ?? 0;
  return minimo > 0 && valorDosItens < minimo ? Math.round((minimo - valorDosItens) * 100) / 100 : 0;
}

// "5,50" ou "5.50" -> 5.5. Vazio ou inválido -> null.
export function lerReais(texto: string): number | null {
  const limpo = texto.replace(/[^\d,.]/g, "");
  if (!limpo) return null;
  const n = Number(limpo.includes(",") ? limpo.replace(/\./g, "").replace(",", ".") : limpo);
  return Number.isFinite(n) ? Math.round(n * 100) / 100 : null;
}

export interface DadosDoCliente {
  nome: string;
  celular: string;
  modo: Modo | null;
  mesa: string;
  cep: string;
  endereco: string; // só a rua; número e bairro vão separados
  numero: string;
  bairro: string;
  cidadeUf: string;
  observacao: string;
  // null = a pessoa ainda não escolheu. Nada vem marcado: quem escolhe "Comer aqui" não está escolhendo Pix agora.
  pagarPorPix: boolean | null;
}

export const DADOS_VAZIOS: DadosDoCliente = { nome: "", celular: "", modo: null, mesa: "", cep: "", endereco: "", numero: "", bairro: "", cidadeUf: "", observacao: "", pagarPorPix: null };

export type Quantidades = Record<number, number>;

export function mudarQuantidade(atual: Quantidades, produtoId: number, delta: number): Quantidades {
  const nova = Math.max(0, Math.min(MAXIMO_POR_ITEM, (atual[produtoId] ?? 0) + delta));
  const resto = { ...atual };
  if (nova === 0) delete resto[produtoId];
  else resto[produtoId] = nova;
  return resto;
}

// precoDe: quanto custam q unidades do item (a tela passa a conta com preço por quantidade, a mesma da API).
export function totalDoPedido<T extends { id: number; preco: number }>(quantidades: Quantidades, itens: T[], precoDe: (item: T, q: number) => number = (i, q) => q * i.preco) {
  let unidades = 0;
  let valor = 0;
  for (const i of itens) {
    const q = quantidades[i.id] ?? 0;
    unidades += q;
    if (q > 0) valor += precoDe(i, q);
  }
  return { unidades, valor: Math.round(valor * 100) / 100 };
}

// Os modos que a loja aceita, na ordem em que aparecem na tela.
export function modosAceitos(m: CardapioOnline["modos"]): Modo[] {
  const lista: Modo[] = [];
  if (m.noLocal) lista.push("NoLocal");
  if (m.retirar) lista.push("Retirar");
  if (m.entrega) lista.push("Entrega");
  return lista;
}

// Agrupa por categoria, mantendo a ordem que veio do servidor.
export function porCategoria<T extends { categoria: string | null }>(itens: T[]): [string, T[]][] {
  const grupos = new Map<string, T[]>();
  for (const i of itens) {
    const g = i.categoria?.trim() || "Outros";
    grupos.set(g, [...(grupos.get(g) ?? []), i]);
  }
  return [...grupos.entries()];
}

// Pedido feito pelo QR Code colado na mesa: entra na conta da mesa e é pago no fim, em "Pedir a conta".
export function pagaNoFimDaMesa(d: DadosDoCliente, mesaDoQr: string | null | undefined): boolean {
  return d.modo === "NoLocal" && !!mesaDoQr?.trim();
}

// O que falta para mandar (mesmas regras do servidor), ou nulo se está tudo certo.
// temPix: a loja recebe Pix pelo site, então a pessoa precisa escolher entre Pix agora e pagar na hora
// (na mesa pelo QR Code não precisa: ela paga no fim).
export function oQueFalta(d: DadosDoCliente, unidades: number, temPix = false, mesaDoQr: string | null = null): string | null {
  if (unidades === 0) return "Escolha pelo menos um item.";
  if (!d.nome.trim()) return "Diga o seu nome para a gente saber de quem é o pedido.";
  if (!d.modo) return "Escolha como quer receber.";
  if (d.modo === "Entrega" && !d.endereco.trim()) return "Informe o endereço da entrega.";
  if (d.modo === "Entrega" && !d.numero.trim()) return "Informe o número da casa.";
  if (d.modo === "Entrega" && !d.bairro.trim()) return "Informe o bairro da entrega.";
  if (d.modo === "Entrega" && !d.celular.trim()) return "Informe um celular para a entrega.";
  if (temPix && d.pagarPorPix === null && !pagaNoFimDaMesa(d, mesaDoQr)) return "Escolha como vai pagar.";
  return null;
}

// Os dois jeitos de pagar, com o nome que combina com o jeito de receber. Pagar na hora nunca abre QR Code:
// a pessoa paga na mesa, no balcão ou na entrega (cartão na maquininha, dinheiro ou Pix lá na hora).
export function opcoesDePagamento(modo: Modo | null) {
  const naHora = modo === "NoLocal" ? "Pagar na mesa" : modo === "Retirar" ? "Pagar no balcão" : modo === "Entrega" ? "Pagar na entrega" : "Pagar na hora";
  return {
    pixAgora: { rotulo: "Pix agora", explicacao: "O QR Code do Pix aparece depois que você mandar o pedido." },
    naHora: { rotulo: naHora, explicacao: "Cartão na maquininha, dinheiro ou Pix lá na hora. Não abre QR Code agora." },
  };
}

// Frase da página do pedido sobre como a pessoa escolheu pagar.
export function fraseDoPagamento(pagarPorPix: boolean, modo: Modo | null, contaDaMesa = false): string {
  if (contaDaMesa) return "Pagamento: no fim, pela conta da mesa (toque em Pedir a conta)";
  if (pagarPorPix) return "Pagamento: Pix agora";
  return `Pagamento: ${opcoesDePagamento(modo).naHora.rotulo.toLowerCase()} (cartão, dinheiro ou Pix na hora)`;
}

// ---------- rascunho no aparelho ----------
// O que a pessoa estava montando fica guardado neste aparelho, separado por loja: se ela voltar da tela do Pix, fechar
// o site ou a internet cair, o pedido volta como estava. Nunca guarda dados de pagamento (só a escolha "Pix agora" ou
// "pagar na hora"). Depois de mandar, o rascunho fica ligado ao pedido enquanto ele ainda pode mudar.

export const VALIDADE_DO_RASCUNHO_MS = 3 * 60 * 60 * 1000; // 3 horas
export const VALIDADE_PARA_MUDAR_MS = 15 * 60 * 1000; // igual ao servidor (PedidoOnlinePublicoController.JanelaParaMudar)

export interface Rascunho {
  qtd: Quantidades;
  dados: DadosDoCliente;
  enviado: { codigo: string; numero: number; em: number } | null; // pedido que ela está mudando
  salvoEm: number;
  geladas?: Geladas; // depósito: quais bebidas ela quer natural
}

export const chaveDoRascunho = (empresaId: number) => `nexo_pedido_rascunho_${empresaId}`;

const texto = (v: unknown, max: number) => (typeof v === "string" ? v.slice(0, max) : "");

// Lê o rascunho guardado, conferindo tudo (o aparelho pode ter qualquer coisa ali). Vencido ou estragado: null.
export function lerRascunho(guardado: string | null, agora: number): Rascunho | null {
  if (!guardado) return null;
  let r: unknown;
  try {
    r = JSON.parse(guardado);
  } catch {
    return null;
  }
  if (!r || typeof r !== "object") return null;
  const o = r as Record<string, unknown>;
  const salvoEm = typeof o.salvoEm === "number" ? o.salvoEm : 0;
  if (!(salvoEm > 0) || agora - salvoEm > VALIDADE_DO_RASCUNHO_MS || salvoEm > agora + 60_000) return null;

  const qtd: Quantidades = {};
  if (o.qtd && typeof o.qtd === "object")
    for (const [id, q] of Object.entries(o.qtd as Record<string, unknown>)) {
      const n = Number(id);
      if (Number.isInteger(n) && n > 0 && typeof q === "number" && Number.isInteger(q) && q > 0) qtd[n] = Math.min(q, MAXIMO_POR_ITEM);
    }

  const d = (o.dados && typeof o.dados === "object" ? o.dados : {}) as Record<string, unknown>;
  const modo = d.modo === "NoLocal" || d.modo === "Retirar" || d.modo === "Entrega" ? d.modo : null;
  const dados: DadosDoCliente = {
    nome: texto(d.nome, 80),
    celular: texto(d.celular, 20),
    modo,
    mesa: texto(d.mesa, 10),
    cep: texto(d.cep, 9),
    endereco: texto(d.endereco, 200),
    numero: texto(d.numero, 20),
    bairro: texto(d.bairro, 80),
    cidadeUf: texto(d.cidadeUf, 60),
    observacao: texto(d.observacao, 200),
    pagarPorPix: typeof d.pagarPorPix === "boolean" ? d.pagarPorPix : null,
  };

  let enviado: Rascunho["enviado"] = null;
  const e = o.enviado as Record<string, unknown> | null | undefined;
  if (e && typeof e === "object" && typeof e.codigo === "string" && /^[A-Za-z0-9_-]{16,40}$/.test(e.codigo) && typeof e.numero === "number" && typeof e.em === "number")
    if (agora - e.em <= VALIDADE_PARA_MUDAR_MS) enviado = { codigo: e.codigo, numero: e.numero, em: e.em };
    else return null; // o pedido já foi mandado e não muda mais: começa um pedido novo, limpo

  const geladas: Geladas = {};
  if (o.geladas && typeof o.geladas === "object")
    for (const [id, g] of Object.entries(o.geladas as Record<string, unknown>)) {
      const n = Number(id);
      if (Number.isInteger(n) && n > 0 && typeof g === "boolean") geladas[n] = g;
    }

  return { qtd, dados, enviado, salvoEm, geladas };
}

export function guardarRascunho(r: Omit<Rascunho, "salvoEm">, agora: number): string {
  return JSON.stringify({ ...r, salvoEm: agora });
}

// Vale a pena guardar? Sem item e sem nada escrito, não ocupa o aparelho.
export function temAlgoParaGuardar(qtd: Quantidades, d: DadosDoCliente): boolean {
  return Object.keys(qtd).length > 0 || !!d.observacao.trim();
}

// Só manda o que ainda está na lista (um item que saiu do cardápio não vai junto).
// mesaDoQr: a mesa que veio no QR Code (o pedido entra na conta da mesa). chave: a mesma em cada nova tentativa do
// mesmo envio, para um toque duplo não somar duas vezes.
export function corpoDoPedido(quantidades: Quantidades, itens: { id: number; escolheGelada?: boolean }[], d: DadosDoCliente, trocarCodigo?: string | null, extra: { mesaDoQr?: string | null; chave?: string | null; confirmouIdade?: boolean; geladas?: Geladas } = {}) {
  const daMesa = pagaNoFimDaMesa(d, extra.mesaDoQr);
  return {
    nomeCliente: d.nome.trim(),
    celular: d.celular.trim() || null,
    modo: d.modo,
    mesa: d.modo === "NoLocal" ? (daMesa ? extra.mesaDoQr!.trim() : d.mesa.trim()) || null : null,
    endereco: d.modo === "Entrega" ? `${d.endereco.trim()}, ${d.numero.trim()} - ${d.bairro.trim()}${d.cidadeUf.trim() ? `, ${d.cidadeUf.trim()}` : ""}${d.cep.trim() ? ` - CEP ${d.cep.trim()}` : ""}` : null,
    observacao: d.observacao.trim() || null,
    pagarPorPix: d.pagarPorPix === true && !daMesa,
    itens: itens
      .filter((i) => (quantidades[i.id] ?? 0) > 0)
      .map((i) => ({ produtoId: i.id, quantidade: quantidades[i.id], gelada: i.escolheGelada ? estaGelada(extra.geladas, i.id) : null })),
    trocarCodigo: trocarCodigo ?? null,
    chave: extra.chave ?? null,
    mesaDoQrCode: daMesa,
    bairro: d.modo === "Entrega" ? d.bairro.trim() || null : null,
    confirmouIdade: extra.confirmouIdade === true,
  };
}

// Chave aleatória de um envio (só letras, números e "-").
export function novaChave(): string {
  try {
    if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") return crypto.randomUUID();
  } catch {
    /* navegador antigo */
  }
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`;
}

// Cardápio aberto pelo QR Code da mesa (para "Pedir mais" e "Voltar ao cardápio" na mesma mesa).
export const linkDoCardapioDaMesa = (empresaId: number, mesa: string | null | undefined, etapaDados = false) => {
  const busca = new URLSearchParams();
  if (mesa?.trim()) busca.set("mesa", mesa.trim());
  if (etapaDados) busca.set("etapa", "dados");
  const q = busca.toString();
  return `/pedir/${empresaId}${q ? `?${q}` : ""}`;
};

// Endereço que a loja manda para os clientes (e que vira o QR Code da mesa). Com o link de nome, fica site/deposito-mg.
export const linkDoCardapio = (origem: string, empresaId: number, linkDaLoja?: string | null) =>
  linkDaLoja ? `${origem}/${linkDaLoja}` : `${origem}/pedir/${empresaId}`;

// Busca do cardápio ("Quer pedir o quê?"): acha pelo nome, pela descrição ou pela categoria, sem ligar para acento.
const semAcento = (t: string) => t.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
export function filtrarItens<T extends { nome: string; categoria: string | null; descricao?: string | null }>(itens: T[], busca: string): T[] {
  const termos = semAcento(busca).split(/\s+/).filter(Boolean);
  if (termos.length === 0) return itens;
  return itens.filter((i) => {
    const texto = semAcento(`${i.nome} ${i.descricao ?? ""} ${i.categoria ?? ""}`);
    return termos.every((t) => texto.includes(t));
  });
}

// Mensagem que o cliente manda no WhatsApp da loja logo depois de fazer o pedido: chega tudo pronto para a loja.
export interface ResumoParaALoja {
  numero: number;
  nomeCliente: string | null;
  modo: Modo | null;
  mesa?: string | null;
  endereco?: string | null;
  observacao?: string | null;
  itens: { nome: string; quantidade: number; subtotal: number }[];
  taxaEntrega?: number | null;
  descontoFidelidade?: number | null;
  total: number;
  pagamento: string; // frase pronta, ex.: "Pix agora"
  link?: string | null; // página do pedido, para a loja e o cliente acompanharem
}

const reais = (v: number) => v.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

export function mensagemDoPedidoParaALoja(p: ResumoParaALoja): string {
  const linhas = [`*Pedido nº ${p.numero}*`];
  if (p.nomeCliente?.trim()) linhas.push(`Cliente: ${p.nomeCliente.trim()}`);
  linhas.push("");
  for (const i of p.itens) linhas.push(`${i.quantidade}x ${i.nome} — ${reais(i.subtotal)}`);
  if (p.taxaEntrega && p.taxaEntrega > 0) linhas.push(`Taxa de entrega — ${reais(p.taxaEntrega)}`);
  if (p.descontoFidelidade && p.descontoFidelidade > 0) linhas.push(`Desconto da fidelidade — -${reais(p.descontoFidelidade)}`);
  linhas.push("", `*Total: ${reais(p.total)}*`);
  if (p.modo) linhas.push(`${NOMES_DOS_MODOS[p.modo]}${p.modo === "NoLocal" && p.mesa?.trim() ? `, mesa ${p.mesa.trim()}` : ""}`);
  if (p.modo === "Entrega" && p.endereco?.trim()) linhas.push(`Endereço: ${p.endereco.trim()}`);
  linhas.push(`Pagamento: ${p.pagamento}`);
  if (p.observacao?.trim()) linhas.push(`Obs.: ${p.observacao.trim()}`);
  if (p.link) linhas.push("", `Acompanhar: ${p.link}`);
  return linhas.join("\n");
}

// O que só este aparelho sabe do pedido (endereço e observação), guardado na aba para a mensagem do WhatsApp.
export const chaveDaMensagem = (codigo: string) => `nexo_pedido_whats_${codigo}`;

// Marca de "já mandei este pedido no WhatsApp da loja", guardada no aparelho. Leva os itens, o jeito de receber,
// o pagamento e o total: se o cliente mudar o pedido depois, a marca não bate e a tela pede para mandar de novo.
export const chaveDoWhatsEnviado = (codigo: string) => `nexo_pedido_whats_enviado_${codigo}`;
export function marcaDoPedidoEnviado(p: { modo: string | null; total: number; pagarPorPix: boolean; itens: { nome: string; quantidade: number }[] }): string {
  const itens = p.itens.map((i) => `${i.quantidade}x${i.nome}`).sort().join(";");
  return `${p.modo ?? ""}|${p.pagarPorPix ? "pix" : "na-hora"}|${p.total.toFixed(2)}|${itens}`;
}
export const linkDoPedido = (origem: string, codigo: string) => `${origem}/pedido/${codigo}`;

// Nesta aba, qual pedido acabou de sair do cardápio: o "← Mudar o pedido" volta uma página do navegador em vez de abrir outra.
export const CHAVE_VEIO_DO_CARDAPIO = "nexo_pedido_veio_do_cardapio";

// ---------- pedir de novo ----------
// O último pedido mandado deste aparelho, por loja: no cardápio aparece "Pedir de novo" e o carrinho enche com um toque.
// Só quantidades e a escolha gelada/natural (nada de pagamento). Vale 90 dias.

export const VALIDADE_DO_ULTIMO_PEDIDO_MS = 90 * 24 * 60 * 60 * 1000;
export const chaveDoUltimoPedido = (empresaId: number) => `nexo_pedido_ultimo_${empresaId}`;

export interface UltimoPedido {
  qtd: Quantidades;
  geladas: Geladas;
  modo: Modo | null;
  em: number;
}

export function guardarUltimoPedido(p: Omit<UltimoPedido, "em">, agora: number): string {
  return JSON.stringify({ ...p, em: agora });
}

export function lerUltimoPedido(guardado: string | null, agora: number): UltimoPedido | null {
  if (!guardado) return null;
  let o: Record<string, unknown>;
  try {
    const r = JSON.parse(guardado);
    if (!r || typeof r !== "object") return null;
    o = r as Record<string, unknown>;
  } catch {
    return null;
  }
  const em = typeof o.em === "number" ? o.em : 0;
  if (!(em > 0) || agora - em > VALIDADE_DO_ULTIMO_PEDIDO_MS || em > agora + 60_000) return null;
  const qtd: Quantidades = {};
  if (o.qtd && typeof o.qtd === "object")
    for (const [id, q] of Object.entries(o.qtd as Record<string, unknown>)) {
      const n = Number(id);
      if (Number.isInteger(n) && n > 0 && typeof q === "number" && Number.isInteger(q) && q > 0) qtd[n] = Math.min(q, MAXIMO_POR_ITEM);
    }
  if (Object.keys(qtd).length === 0) return null;
  const geladas: Geladas = {};
  if (o.geladas && typeof o.geladas === "object")
    for (const [id, g] of Object.entries(o.geladas as Record<string, unknown>)) {
      const n = Number(id);
      if (Number.isInteger(n) && n > 0 && typeof g === "boolean") geladas[n] = g;
    }
  const modo = o.modo === "NoLocal" || o.modo === "Retirar" || o.modo === "Entrega" ? o.modo : null;
  return { qtd, geladas, modo, em };
}

// O que ainda dá para pedir de novo (o que saiu do cardápio ou acabou fica de fora) e o nome do que ficou de fora.
export function repetirPedido(ultimo: UltimoPedido, itens: { id: number; nome: string }[]) {
  const noCardapio = new Map(itens.map((i) => [i.id, i]));
  const qtd: Quantidades = {};
  let faltaram = 0;
  for (const [id, q] of Object.entries(ultimo.qtd)) {
    const n = Number(id);
    if (noCardapio.has(n)) qtd[n] = q;
    else faltaram++;
  }
  const resumo = Object.entries(qtd).map(([id, q]) => `${q}x ${noCardapio.get(Number(id))!.nome}`);
  return { qtd, faltaram, resumo };
}
