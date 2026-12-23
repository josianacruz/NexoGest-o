// Desconto na hora da venda: preço combinado num item (de R$ 15 por R$ 12,50) e desconto no total (em R$ ou %).
// Funções puras, com teste automático. A API confere tudo de novo.

/** "12,50" ou "12.50" -> 12.5. Vazio ou inválido -> null. */
export function lerValor(texto: string | null | undefined): number | null {
  const t = (texto ?? "").trim().replace(/\s/g, "").replace(/^R\$/i, "");
  if (!t) return null;
  const n = Number(t.includes(",") ? t.replace(/\./g, "").replace(",", ".") : t);
  return Number.isFinite(n) && n >= 0 ? Math.round(n * 100) / 100 : null;
}

/** Desconto no total em reais: % vira reais; nunca passa do subtotal nem fica negativo. */
export function descontoEmReais(subtotal: number, valor: number | null, tipo: "R$" | "%"): number {
  if (!valor || valor <= 0 || subtotal <= 0) return 0;
  const reais = tipo === "%" ? (subtotal * Math.min(valor, 100)) / 100 : valor;
  return Math.round(Math.min(reais, subtotal) * 100) / 100;
}

/** Preço combinado só vale se baixar o preço (é desconto). Mais caro que o normal: ignora e devolve a mensagem. */
export function conferirPrecoCombinado(combinado: number | null, subtotalNormal: number, quantidade: number): { valido: boolean; erro: string | null } {
  if (combinado === null) return { valido: false, erro: null };
  if (Math.round(combinado * quantidade * 100) > Math.round(subtotalNormal * 100))
    return { valido: false, erro: "O preço combinado não pode ser maior que o normal." };
  return { valido: true, erro: null };
}

/**
 * Valor final: a dona digita quanto vai cobrar e o sistema calcula o desconto (total - valor final).
 * Valor final maior que o total não vira desconto negativo: devolve 0 e a mensagem.
 */
export function descontoPorValorFinal(subtotal: number, valorFinal: number | null): { desconto: number; erro: string | null } {
  if (valorFinal === null || subtotal <= 0) return { desconto: 0, erro: null };
  if (Math.round(valorFinal * 100) > Math.round(subtotal * 100))
    return { desconto: 0, erro: `O valor final não pode ser maior que o total (R$ ${subtotal.toFixed(2)}).` };
  return { desconto: Math.round((subtotal - valorFinal) * 100) / 100, erro: null };
}

export type TipoDesconto = "R$" | "%" | "final";

/** Desconto no total a partir do que a dona digitou: em R$, em % ou o valor final que vai cobrar. */
export function calcularDescontoNoTotal(subtotal: number, texto: string, tipo: TipoDesconto): { desconto: number; erro: string | null } {
  const valor = lerValor(texto);
  if (tipo === "final") return descontoPorValorFinal(subtotal, valor);
  return { desconto: descontoEmReais(subtotal, valor, tipo), erro: null };
}
