// Combo: produto com preço fechado (ex.: Saquinho + 2 Jesus + Folha por R$ 25). Na venda entra o preço do combo
// e o estoque que baixa é o de cada item de dentro. Tudo aqui é função pura (sem tela), para ter teste automático.

export interface ItemDoCombo {
  produtoId: number;
  nome?: string;
  quantidade: number;
  // Dose em ml no copão (ex.: 60 ml de whisky), ou em g no gelo a granel. Sem ml, é por unidade.
  ml?: number;
  // Unidade da dose, conforme o insumo: "ml" (padrão) ou "g".
  unidade?: string;
}

export interface ProdutoComCombo {
  id: number;
  nome: string;
  preco: number;
  ehCombo?: boolean;
  itensCombo?: ItemDoCombo[] | null;
  // A dona pode esconder o que vem dentro do combo (na venda e no Story).
  mostrarItensCombo?: boolean;
}

/** "Saquinho + 2 Jesus + Folha": o que vai dentro do combo, para a venda e para a arte. */
export function resumoDoCombo(itens: ItemDoCombo[] | null | undefined, nomes?: Map<number, string>): string {
  return (itens ?? [])
    .filter((i) => i.quantidade > 0 || (i.ml ?? 0) > 0)
    .map((i) => {
      const nome = i.nome ?? nomes?.get(i.produtoId) ?? "";
      if ((i.ml ?? 0) > 0) return `${i.ml}${i.unidade === "g" ? "g" : "ml"} ${nome}`;
      return i.quantidade > 1 ? `${i.quantidade} ${nome}` : nome;
    })
    .filter(Boolean)
    .join(" + ");
}

/** Texto da opção na venda: combo mostra o que tem dentro, para a pessoa saber o que está vendendo. */
export function rotuloParaVenda(p: ProdutoComCombo): string {
  const preco = `R$ ${p.preco.toFixed(2).replace(".", ",")}`;
  if (!p.ehCombo) return `${p.nome} — ${preco}`;
  const dentro = p.mostrarItensCombo === false ? "" : resumoDoCombo(p.itensCombo);
  return `🎁 ${p.nome}${dentro ? ` (${dentro})` : ""} — ${preco}`;
}

function semAcento(texto: string): string {
  return texto.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim();
}

/** Busca da venda: acha pelo nome e, no combo, também pelo nome de um item de dentro ("jesus" acha os combos com Jesus). */
export function filtrarParaVenda<T extends ProdutoComCombo>(produtos: T[], termo: string): T[] {
  const t = semAcento(termo);
  if (!t) return produtos;
  const casa = (p: T) =>
    semAcento(p.nome).includes(t) || (p.itensCombo ?? []).some((i) => semAcento(i.nome ?? "").includes(t));
  // Combos primeiro: quem digita o nome de um item numa loja com combo quase sempre quer o combo.
  return produtos.filter(casa).sort((a, b) => Number(!!b.ehCombo) - Number(!!a.ehCombo));
}

/** Quanto sai de estoque de cada item: "2 combos" de "Saquinho + 2 Jesus" = 2 saquinhos e 4 Jesus. */
export function baixasDoCombo(itens: ItemDoCombo[], quantidadeDeCombos: number): ItemDoCombo[] {
  return itens.map((i) => ({ ...i, quantidade: i.quantidade * quantidadeDeCombos }));
}

/** Quantos combos dá pra montar com o estoque dos itens (o que acaba primeiro manda). */
export function combosDisponiveis(itens: { quantidade: number; estoque: number }[]): number {
  if (itens.length === 0) return 0;
  return Math.max(0, Math.min(...itens.map((i) => (i.quantidade > 0 ? Math.floor(i.estoque / i.quantidade) : 0))));
}

/** Confere a lista do formulário antes de mandar: mesmas regras da API. Devolve a mensagem ou null. */
export function erroDoCombo(itens: ItemDoCombo[]): string | null {
  const validos = itens.filter((i) => i.produtoId > 0);
  if (validos.length === 0) return "Escolha pelo menos um produto para o combo.";
  if (validos.some((i) => (i.ml ?? 0) < 0 || (i.ml ?? 0) > 5000))
    return "A dose de cada insumo em ml ou g vai de 1 a 5000.";
  if (validos.some((i) => !(i.ml ?? 0) && (!Number.isInteger(i.quantidade) || i.quantidade < 1 || i.quantidade > 999)))
    return "A quantidade de cada produto do combo vai de 1 a 999.";
  if (new Set(validos.map((i) => i.produtoId)).size !== validos.length)
    return "O mesmo produto apareceu duas vezes no combo. Junte numa linha só e mude a quantidade.";
  if (validos.length > 20) return "O combo pode ter no máximo 20 produtos diferentes.";
  return null;
}

/** Quanto os itens valeriam separados, para a arte mostrar o "de R$ X por R$ Y". */
export function precoSeparado(itens: ItemDoCombo[], precos: Map<number, number>): number {
  return Math.round(itens.reduce((s, i) => s + (precos.get(i.produtoId) ?? 0) * i.quantidade, 0) * 100) / 100;
}

// ---------- Preço por quantidade ("1 por R$ 15, 2 por R$ 25") ----------

export interface FaixaPreco {
  quantidade: number;
  preco: number;
}

const reais = (v: number) => `R$ ${v.toFixed(2).replace(".", ",")}`;

/** Custo do combo: soma do custo de cada item vezes a quantidade (saquinho + Jesus + folha). */
export function custoDoCombo(itens: ItemDoCombo[], custos: Map<number, number>, conteudosMl?: Map<number, number>): number {
  return Math.round(itens.reduce((s, i) => {
    const custo = custos.get(i.produtoId) ?? 0;
    const conteudo = conteudosMl?.get(i.produtoId) ?? 0;
    return s + ((i.ml ?? 0) > 0 && conteudo > 0 ? (custo / conteudo) * (i.ml ?? 0) : custo * i.quantidade);
  }, 0) * 100) / 100;
}

/** Quanto cobra por N unidades: pacote maior primeiro, o resto pelo preço de 1. Mesma conta da API. */
export function totalComFaixas(precoUnitario: number, faixas: FaixaPreco[] | null | undefined, quantidade: number): number {
  let resta = quantidade;
  let total = 0;
  for (const f of [...(faixas ?? [])].filter((f) => f.quantidade >= 2).sort((a, b) => b.quantidade - a.quantidade)) {
    const pacotes = Math.floor(resta / f.quantidade);
    resta -= pacotes * f.quantidade;
    total += pacotes * f.preco;
  }
  return Math.round((total + resta * precoUnitario) * 100) / 100;
}

/** "1 por R$ 15,00 · 2 por R$ 25,00" para a venda, a comanda e a arte. Sem faixa: só o preço. */
export function textoDasFaixas(precoUnitario: number, faixas: FaixaPreco[] | null | undefined): string {
  const lista = [...(faixas ?? [])].filter((f) => f.quantidade >= 2).sort((a, b) => a.quantidade - b.quantidade);
  if (lista.length === 0) return reais(precoUnitario);
  return [`1 por ${reais(precoUnitario)}`, ...lista.map((f) => `${f.quantidade} por ${reais(f.preco)}`)].join(" · ");
}

/** Confere as faixas do formulário: mesmas regras da API. */
export function erroDasFaixas(faixas: FaixaPreco[]): string | null {
  if (faixas.length > 5) return "Coloque no máximo 5 preços por quantidade.";
  if (faixas.some((f) => !Number.isInteger(f.quantidade) || f.quantidade < 2 || f.quantidade > 999))
    return "O preço por quantidade vale a partir de 2 unidades. O preço de 1 unidade é o campo Preço.";
  if (faixas.some((f) => !(f.preco > 0))) return "Cada preço por quantidade precisa ser maior que zero.";
  if (new Set(faixas.map((f) => f.quantidade)).size !== faixas.length) return "A mesma quantidade apareceu duas vezes.";
  return null;
}
