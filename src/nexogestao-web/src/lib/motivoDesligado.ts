// Botão apagado diz o porquê: em vez de um botão cinza sem explicação, a tela mostra o que falta.
// Devolve a primeira coisa que falta (ou null quando o botão está liberado).

export function motivoDeFechar(e: {
  semItens: boolean;
  oQue?: "venda" | "comanda";
  precisaDeCliente: boolean;
  temCliente: boolean;
  fiado: boolean;
  temVencimento: boolean;
  erroNoValor: string | null | undefined;
}): string | null {
  if (e.semItens) return e.oQue === "comanda" ? "Ponha pelo menos um item na comanda." : "Ponha pelo menos um produto na venda.";
  if (e.precisaDeCliente && !e.temCliente) return "Escolha o cliente primeiro (no fiado, o sistema precisa saber quem vai pagar).";
  if (e.fiado && !e.temVencimento) return "Escolha o dia em que o cliente vai pagar.";
  if (e.erroNoValor) return e.erroNoValor;
  return null;
}

// Nome curto demais (cadastro de cliente, conta nova, nome da loja).
export function motivoDoNome(nome: string, minimo = 2, oQue = "o nome"): string | null {
  const n = nome.trim().length;
  if (n === 0) return `Falta ${oQue}.`;
  if (n < minimo) return `Escreva ${oQue} com pelo menos ${minimo} letras.`;
  return null;
}
