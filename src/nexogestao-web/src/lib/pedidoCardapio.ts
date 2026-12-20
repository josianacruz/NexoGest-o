// Pedido de comida e bebida pelo celular, na página de agendar do salão. A tela só guarda as quantidades:
// o preço que vale é o que o servidor calcula.
export const MAXIMO_POR_ITEM = 10;

export type Quantidades = Record<number, number>;

export function mudarQuantidade(atual: Quantidades, produtoId: number, delta: number): Quantidades {
  const nova = Math.max(0, Math.min(MAXIMO_POR_ITEM, (atual[produtoId] ?? 0) + delta));
  const resto = { ...atual };
  if (nova === 0) delete resto[produtoId];
  else resto[produtoId] = nova;
  return resto;
}

export function totalDoPedido(quantidades: Quantidades, itens: { id: number; preco: number }[]) {
  let unidades = 0;
  let valor = 0;
  for (const i of itens) {
    const q = quantidades[i.id] ?? 0;
    unidades += q;
    valor += q * i.preco;
  }
  return { unidades, valor: Math.round(valor * 100) / 100 };
}

// Só manda o que ainda está na lista (um item que saiu do cardápio não vai junto).
export function corpoDoPedido(quantidades: Quantidades, itens: { id: number }[], nomeCliente: string, celular: string) {
  return {
    nomeCliente: nomeCliente.trim(),
    celular: celular.trim() || null,
    itens: itens.filter((i) => (quantidades[i.id] ?? 0) > 0).map((i) => ({ produtoId: i.id, quantidade: quantidades[i.id] })),
  };
}
