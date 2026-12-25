// Dividir a conta da comanda na hora de fechar: em partes iguais ou pelo que cada um consumiu.
// É só a conta para mostrar à mesa ("Josiana paga R$ 30, Ana paga R$ 40"): não muda a comanda nem o pagamento.
// Tudo em centavos, para a soma das partes bater sempre com o total (sem sobrar ou faltar 1 centavo).

export interface ItemParaDividir {
  id: number;
  nome: string;
  quantidade: number;
  /** Valor da linha já com o preço por quantidade ("2 por R$ 25"). */
  subtotal: number;
}

export interface PessoaDaDivisao {
  nome: string;
  /** Quantas unidades de cada item (pelo id da linha da comanda) ficam com esta pessoa. */
  itens: Record<number, number>;
}

export interface LinhaDoResumo {
  nome: string;
  itens: { nome: string; quantidade: number }[];
  valor: number;
}

export interface ResumoPorItem {
  pessoas: LinhaDoResumo[];
  /** O que ainda não foi puxado para ninguém (já com o desconto). */
  restante: number;
  itensRestantes: { nome: string; quantidade: number }[];
  total: number;
}

const centavos = (v: number) => Math.round(v * 100);
const reais = (c: number) => c / 100;

/**
 * Reparte um valor em centavos de acordo com os pesos, sem perder centavo:
 * cada parte recebe o arredondado para baixo e os centavos que sobram vão para as maiores frações.
 */
export function repartirCentavos(totalCentavos: number, pesos: number[]): number[] {
  const somaPesos = pesos.reduce((s, p) => s + Math.max(0, p), 0);
  if (totalCentavos <= 0 || somaPesos <= 0) return pesos.map(() => 0);
  const exatos = pesos.map((p) => (totalCentavos * Math.max(0, p)) / somaPesos);
  const partes = exatos.map((e) => Math.floor(e));
  let sobra = totalCentavos - partes.reduce((s, p) => s + p, 0);
  const ordem = exatos
    .map((e, i) => ({ i, fracao: e - Math.floor(e) }))
    .sort((a, b) => b.fracao - a.fracao || a.i - b.i);
  for (let k = 0; sobra > 0 && ordem.length > 0; k = (k + 1) % ordem.length, sobra--) partes[ordem[k].i] += 1;
  return partes;
}

/** Dividir o total por N pessoas: os centavos que não dividem certo vão para as primeiras. */
export function dividirIgual(total: number, pessoas: number): number[] {
  const n = Math.floor(pessoas);
  if (!Number.isFinite(n) || n < 1) return [];
  return repartirCentavos(centavos(total), Array(n).fill(1)).map(reais);
}

/** Quantas unidades de um item já foram puxadas para todas as pessoas juntas. */
export function quantidadePuxada(pessoas: PessoaDaDivisao[], itemId: number): number {
  return pessoas.reduce((s, p) => s + (p.itens[itemId] ?? 0), 0);
}

/**
 * Limpa a divisão quando a comanda mudou (item removido ou quantidade menor):
 * nunca deixa puxar mais unidades do que a comanda tem.
 */
export function ajustarAosItens(pessoas: PessoaDaDivisao[], itens: ItemParaDividir[]): PessoaDaDivisao[] {
  const disponivel = new Map(itens.map((i) => [i.id, Math.max(0, Math.floor(i.quantidade))]));
  return pessoas.map((p) => {
    const novos: Record<number, number> = {};
    for (const [chave, qtd] of Object.entries(p.itens)) {
      const id = Number(chave);
      const resta = disponivel.get(id) ?? 0;
      const fica = Math.min(Math.max(0, Math.floor(qtd)), resta);
      if (fica > 0) novos[id] = fica;
      disponivel.set(id, resta - fica);
    }
    return { nome: p.nome, itens: novos };
  });
}

/**
 * Dividir pelo que cada um consumiu. Cada linha da comanda é repartida pelas unidades
 * (5 de 10 cervejas = metade do valor da linha); o que ninguém puxou fica como "restante".
 * O desconto da comanda é repartido na mesma proporção, para a soma bater com o total cobrado.
 */
export function dividirPorItem(itens: ItemParaDividir[], pessoasEntrada: PessoaDaDivisao[], desconto = 0): ResumoPorItem {
  const pessoas = ajustarAosItens(pessoasEntrada, itens);
  const brutoPessoa = pessoas.map(() => 0);
  let brutoRestante = 0;
  const itensRestantes: { nome: string; quantidade: number }[] = [];

  for (const item of itens) {
    const qtdTotal = Math.max(0, Math.floor(item.quantidade));
    if (qtdTotal === 0) continue;
    const porPessoa = pessoas.map((p) => p.itens[item.id] ?? 0);
    const sobra = qtdTotal - porPessoa.reduce((s, q) => s + q, 0);
    const partes = repartirCentavos(centavos(item.subtotal), [...porPessoa, sobra]);
    porPessoa.forEach((_, i) => (brutoPessoa[i] += partes[i]));
    brutoRestante += partes[partes.length - 1];
    if (sobra > 0) itensRestantes.push({ nome: item.nome, quantidade: sobra });
  }

  const brutoTotal = brutoPessoa.reduce((s, v) => s + v, 0) + brutoRestante;
  const descontoCentavos = Math.min(Math.max(0, centavos(desconto)), brutoTotal);
  const descontos = repartirCentavos(descontoCentavos, [...brutoPessoa, brutoRestante]);

  return {
    pessoas: pessoas.map((p, i) => ({
      nome: p.nome,
      itens: itens
        .filter((item) => (p.itens[item.id] ?? 0) > 0)
        .map((item) => ({ nome: item.nome, quantidade: p.itens[item.id] })),
      valor: reais(brutoPessoa[i] - descontos[i]),
    })),
    restante: reais(brutoRestante - descontos[descontos.length - 1]),
    itensRestantes,
    total: reais(brutoTotal - descontoCentavos),
  };
}

const brl = (v: number) => `R$ ${v.toFixed(2).replace(".", ",")}`;
const listaDeItens = (itens: { nome: string; quantidade: number }[]) =>
  itens.map((i) => `${i.quantidade}x ${i.nome}`).join(", ");

/** Texto para copiar e mandar no WhatsApp da mesa. */
export function textoDoResumo(
  titulo: string,
  linhas: { nome: string; valor: number; itens?: { nome: string; quantidade: number }[] }[],
  total: number,
  restante = 0,
): string {
  const corpo = linhas.map((l) => {
    const itens = l.itens && l.itens.length > 0 ? ` (${listaDeItens(l.itens)})` : "";
    return `${l.nome}: ${brl(l.valor)}${itens}`;
  });
  if (restante > 0) corpo.push(`Falta dividir: ${brl(restante)}`);
  return [titulo, ...corpo, `Total: ${brl(total)}`].join("\n");
}
