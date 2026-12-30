// Aviso de fiado no sininho (vence hoje ou venceu): o texto da cobrança que a dona manda pelo WhatsApp dela
// e a data que já vem marcada para prorrogar. O sistema nunca manda nada para a cliente sozinho.
// Sem import de outros arquivos: os testes rodam este arquivo direto no Node.

const reais = (v: number) => `R$ ${v.toFixed(2).replace(".", ",")}`;

// O vencimento é só o dia (gravado à meia-noite UTC): mostra sem mudar de dia pelo fuso.
export function diaDoVencimento(vencimento: string): string {
  return new Date(vencimento).toLocaleDateString("pt-BR", { timeZone: "UTC", day: "2-digit", month: "2-digit" });
}

// Hoje no horário de Brasília, no formato do campo de data (AAAA-MM-DD).
export function hojeNaLoja(agora: Date = new Date()): string {
  return agora.toLocaleDateString("en-CA", { timeZone: "America/Sao_Paulo" });
}

// Amanhã no horário de Brasília: a data que já vem marcada (e a primeira que dá para escolher) ao prorrogar.
export function amanhaNaLoja(agora: Date = new Date()): string {
  const [a, m, d] = hojeNaLoja(agora).split("-").map(Number);
  return new Date(Date.UTC(a, m - 1, d + 1)).toISOString().slice(0, 10);
}

function nomeDaLoja(nomeLoja?: string | null): string {
  return (nomeLoja ?? "").split("|")[0].trim();
}

// Mensagem educada, curta, no tom da dona. Vence hoje: lembra. Venceu: lembra e diz para desconsiderar se já pagou.
export function mensagemDeCobranca(nome: string, valor: number, vencimento: string, nomeLoja?: string | null, agora: Date = new Date()): string {
  const primeiroNome = nome.trim().split(/\s+/)[0] || nome;
  const loja = nomeDaLoja(nomeLoja);
  const daLoja = loja ? ` aqui da ${loja}` : "";
  const venceHoje = vencimento.slice(0, 10) >= hojeNaLoja(agora);
  if (venceHoje)
    return `Oi, ${primeiroNome}! Tudo bem? Passando para lembrar que o pagamento de ${reais(valor)}${daLoja} vence hoje (${diaDoVencimento(vencimento)}). Qualquer dúvida, é só me chamar. 😊`;
  return `Oi, ${primeiroNome}! Tudo bem? Passando para lembrar do pagamento de ${reais(valor)}${daLoja}, que venceu em ${diaDoVencimento(vencimento)}. Se você já pagou, pode desconsiderar. Qualquer dúvida, é só me chamar. 😊`;
}

// Confere a data escolhida para prorrogar: precisa ser depois de hoje e dentro de 1 ano (a API confere de novo).
export function conferirNovaData(novaData: string, agora: Date = new Date()): { ok: true } | { ok: false; erro: string } {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(novaData)) return { ok: false, erro: "Escolha o novo dia." };
  const hoje = hojeNaLoja(agora);
  if (novaData <= hoje) return { ok: false, erro: "Escolha um dia depois de hoje." };
  const [a, m, d] = hoje.split("-").map(Number);
  const limite = new Date(Date.UTC(a + 1, m - 1, d)).toISOString().slice(0, 10);
  if (novaData > limite) return { ok: false, erro: "Escolha um dia dentro de 1 ano." };
  return { ok: true };
}
