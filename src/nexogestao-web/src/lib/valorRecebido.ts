// "Valor recebido" do pagamento em dinheiro. Funções puras, com teste automático. A API confere tudo de novo.

/** Acima disso no "Valor recebido" quase sempre é um código bipado no lugar errado. */
export const RECEBIDO_MAXIMO = 99_999.99;

/** Só números, 8 ou mais (sem vírgula nem ponto): é um código de barras, não dinheiro. */
export function pareceCodigoDeBarras(texto: string | null | undefined): boolean {
  return /^\d{8,}$/.test((texto ?? "").trim());
}

/** Deixa no campo só o que serve para dinheiro: números, vírgula e ponto. */
export function soDinheiro(texto: string): string {
  return texto.replace(/[^\d.,]/g, "");
}

export type LeituraDoRecebido =
  | { tipo: "exato" } // campo vazio (ou igual ao total): pagou o valor certinho, sem troco
  | { tipo: "troco"; recebido: number; troco: number }
  | { tipo: "falta"; recebido: number; falta: number }
  | { tipo: "codigo"; codigo: string }
  | { tipo: "alto" }
  | { tipo: "invalido" };

/** "20,70" ou "20.70" -> 20.7 (igual ao lerValor do desconto; fica aqui para o teste rodar sozinho). */
function lerReais(t: string): number | null {
  const limpo = t.replace(/\s/g, "").replace(/^R\$/i, "");
  if (!/^[\d.,]+$/.test(limpo) || (limpo.match(/,/g) ?? []).length > 1) return null;
  const n = Number(limpo.includes(",") ? limpo.replace(/\./g, "").replace(",", ".") : limpo);
  return Number.isFinite(n) && n >= 0 ? Math.round(n * 100) / 100 : null;
}

const centavos = (n: number) => Math.round(n * 100) / 100;

/** O que o caixa digitou no "Valor recebido", comparado com o total da venda. */
export function lerValorRecebido(texto: string | null | undefined, total: number): LeituraDoRecebido {
  const t = (texto ?? "").trim();
  if (!t) return { tipo: "exato" };
  if (pareceCodigoDeBarras(t)) return { tipo: "codigo", codigo: t };
  const recebido = lerReais(t);
  if (recebido === null) return { tipo: "invalido" };
  if (recebido > RECEBIDO_MAXIMO) return { tipo: "alto" };
  const diferenca = centavos(recebido - total);
  if (diferenca === 0) return { tipo: "exato" };
  return diferenca > 0
    ? { tipo: "troco", recebido, troco: diferenca }
    : { tipo: "falta", recebido, falta: centavos(-diferenca) };
}
