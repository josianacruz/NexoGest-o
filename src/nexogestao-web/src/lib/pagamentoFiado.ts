// Pagamento de fiado na lista de vendas: confere o valor antes de mandar para a API,
// para que tocar em "registrar" sem valor mostre um aviso em vez de não fazer nada.

export type ConferenciaDoPagamento = { ok: true; valor: number } | { ok: false; erro: string };

function emReais(valor: number): string {
  return valor.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
}

// texto: o que foi digitado no campo "pagar" (aceita vírgula ou ponto); saldo: quanto a cliente deve.
export function conferirPagamentoFiado(texto: string | null | undefined, saldo: number): ConferenciaDoPagamento {
  const limpo = (texto ?? "").trim().replace(/\s/g, "").replace(",", ".");
  if (!limpo) return { ok: false, erro: "Coloque o valor que a cliente pagou." };

  const valor = Number(limpo);
  if (!Number.isFinite(valor)) return { ok: false, erro: "Esse valor não parece um número. Ex.: 10,00" };
  if (valor <= 0) return { ok: false, erro: "O valor precisa ser maior que zero." };

  const centavos = Math.round(valor * 100);
  if (centavos > Math.round(saldo * 100)) {
    return { ok: false, erro: `O valor passa do que ela deve (${emReais(saldo)}).` };
  }
  return { ok: true, valor: centavos / 100 };
}
