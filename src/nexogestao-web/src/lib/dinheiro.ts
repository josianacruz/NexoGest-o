// Dinheiro sempre do mesmo jeito em todas as telas: R$ 10,00 (vírgula nos centavos, ponto no milhar).
export const reais = (v: number) => (Number.isFinite(v) ? v : 0).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
