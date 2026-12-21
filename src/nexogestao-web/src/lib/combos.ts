// Combo: produto com preço fechado (ex.: Saquinho + 2 Jesus + Folha por R$ 25). Na venda entra o preço do combo
// e o estoque que baixa é o de cada item de dentro. Tudo aqui é função pura (sem tela), para ter teste automático.

export interface ItemDoCombo {
  produtoId: number;
  nome?: string;
  quantidade: number;
}

export interface ProdutoComCombo {
  id: number;
  nome: string;
  preco: number;
  ehCombo?: boolean;
  itensCombo?: ItemDoCombo[] | null;
}

/** "Saquinho + 2 Jesus + Folha": o que vai dentro do combo, para a venda e para a arte. */
export function resumoDoCombo(itens: ItemDoCombo[] | null | undefined, nomes?: Map<number, string>): string {
  return (itens ?? [])
    .filter((i) => i.quantidade > 0)
    .map((i) => {
      const nome = i.nome ?? nomes?.get(i.produtoId) ?? "";
      return i.quantidade > 1 ? `${i.quantidade} ${nome}` : nome;
    })
    .filter(Boolean)
    .join(" + ");
}

/** Texto da opção na venda: combo mostra o que tem dentro, para a pessoa saber o que está vendendo. */
export function rotuloParaVenda(p: ProdutoComCombo): string {
  const preco = `R$ ${p.preco.toFixed(2).replace(".", ",")}`;
  if (!p.ehCombo) return `${p.nome} — ${preco}`;
  const dentro = resumoDoCombo(p.itensCombo);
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
  if (validos.some((i) => !Number.isInteger(i.quantidade) || i.quantidade < 1 || i.quantidade > 999))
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
