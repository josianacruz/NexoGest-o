// Pedido pelo site da lanchonete, restaurante ou bar. A tela só guarda quantidades e escolhas:
// o preço, o total e o Pix quem calcula é o servidor.

export const MAXIMO_POR_ITEM = 20;

export type Modo = "NoLocal" | "Retirar" | "Entrega";
export type TipoChavePix = "Cpf" | "Cnpj" | "Celular" | "Email" | "Aleatoria";

export const NOMES_DOS_MODOS: Record<Modo, string> = {
  NoLocal: "Comer aqui",
  Retirar: "Retirar no balcão",
  Entrega: "Entrega",
};

export const NOMES_DAS_CHAVES: Record<TipoChavePix, string> = {
  Celular: "Celular",
  Cpf: "CPF",
  Cnpj: "CNPJ",
  Email: "E-mail",
  Aleatoria: "Chave aleatória",
};

export interface ItemCardapio {
  id: number;
  nome: string;
  preco: number;
  categoria: string | null;
  fotoUrl: string | null;
  faixasPreco?: { quantidade: number; preco: number }[]; // "2 por R$ 25" (a conta fica com quem chama, ver combos.ts)
}

export interface CardapioOnline {
  loja: { nome: string; whatsApp: string | null };
  aviso: string | null;
  modos: { noLocal: boolean; retirar: boolean; entrega: boolean };
  temPix: boolean;
  itens: ItemCardapio[];
}

export interface DadosDoCliente {
  nome: string;
  celular: string;
  modo: Modo | null;
  mesa: string;
  endereco: string;
  observacao: string;
  pagarPorPix: boolean;
}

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

// O que falta para mandar (mesmas regras do servidor), ou nulo se está tudo certo.
export function oQueFalta(d: DadosDoCliente, unidades: number): string | null {
  if (unidades === 0) return "Escolha pelo menos um item.";
  if (!d.nome.trim()) return "Diga o seu nome para a gente saber de quem é o pedido.";
  if (!d.modo) return "Escolha como quer receber.";
  if (d.modo === "Entrega" && !d.endereco.trim()) return "Informe o endereço da entrega.";
  if (d.modo === "Entrega" && !d.celular.trim()) return "Informe um celular para a entrega.";
  return null;
}

// Só manda o que ainda está na lista (um item que saiu do cardápio não vai junto).
export function corpoDoPedido(quantidades: Quantidades, itens: { id: number }[], d: DadosDoCliente) {
  return {
    nomeCliente: d.nome.trim(),
    celular: d.celular.trim() || null,
    modo: d.modo,
    mesa: d.modo === "NoLocal" ? d.mesa.trim() || null : null,
    endereco: d.modo === "Entrega" ? d.endereco.trim() || null : null,
    observacao: d.observacao.trim() || null,
    pagarPorPix: d.pagarPorPix,
    itens: itens.filter((i) => (quantidades[i.id] ?? 0) > 0).map((i) => ({ produtoId: i.id, quantidade: quantidades[i.id] })),
  };
}

// Endereço que a loja manda para os clientes (e que vira o QR Code da mesa).
export const linkDoCardapio = (origem: string, empresaId: number) => `${origem}/pedir/${empresaId}`;
export const linkDoPedido = (origem: string, codigo: string) => `${origem}/pedido/${codigo}`;
