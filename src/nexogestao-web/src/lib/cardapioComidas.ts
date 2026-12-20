// Cardápio de comidas e bebidas do salão: só nome, foto, preço e o tipo. Sem custo nem estoque.
export type TipoItem = "Comida" | "Bebida";

export interface ItemDoCardapio {
  id: number;
  nome: string;
  categoria?: string | null;
  preco: number;
  fotoUrl?: string | null;
  ativo: boolean;
  custo?: number;
  estoque?: number;
  estoqueMinimo?: number;
}

export function tipoDoItem(categoria?: string | null): TipoItem | null {
  const c = (categoria ?? "").trim().toLowerCase();
  if (c === "comida" || c === "comidas") return "Comida";
  if (c === "bebida" || c === "bebidas") return "Bebida";
  return null;
}

// Só o que é comida ou bebida e está no cardápio, comidas primeiro e em ordem de nome.
export function itensDoCardapio(lista: ItemDoCardapio[]): ItemDoCardapio[] {
  return lista
    .filter((i) => i.ativo && tipoDoItem(i.categoria) !== null)
    .sort((a, b) => (tipoDoItem(a.categoria) === tipoDoItem(b.categoria) ? a.nome.localeCompare(b.nome, "pt-BR") : tipoDoItem(a.categoria) === "Comida" ? -1 : 1));
}

// Corpo do PUT de produto que mexe só no que o cardápio mostra, sem estragar custo nem estoque antigos.
export function corpoDeAtualizacao(item: ItemDoCardapio, mudancas: { nome?: string; tipo?: TipoItem; preco?: number; fotoUrl?: string | null; ativo?: boolean }) {
  return {
    nome: mudancas.nome ?? item.nome,
    categoria: mudancas.tipo ?? tipoDoItem(item.categoria) ?? item.categoria ?? null,
    preco: mudancas.preco ?? item.preco,
    custo: Math.max(0, item.custo ?? 0),
    estoque: Math.max(0, item.estoque ?? 0),
    estoqueMinimo: Math.max(0, item.estoqueMinimo ?? 0),
    fotoUrl: mudancas.fotoUrl !== undefined ? mudancas.fotoUrl : (item.fotoUrl ?? null),
    ativo: mudancas.ativo ?? item.ativo,
  };
}

// Arte do cardápio de comidas: só os itens e o preço. Sem QR Code nem "Agende pelo celular", que são do cardápio de serviços.
export function dadosDaArteDeComidas(itens: ItemDoCardapio[], loja: { nomeSalao: string; slogan?: string | null; logoUrl?: string | null }) {
  return {
    nomeSalao: loja.nomeSalao,
    slogan: loja.slogan,
    logoUrl: loja.logoUrl,
    titulo: "Cardápio",
    servicos: itens.map((i) => ({ id: i.id, nome: i.nome, preco: i.preco, duracaoMinutos: 0 })),
    mostrarDuracao: false,
    link: "",
    qrDataUrl: null,
  };
}
