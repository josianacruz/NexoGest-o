// Textos prontos do Marketing do salão: a dona só confere e envia no WhatsApp. Tudo em um toque.

export const PERIODOS_SEM_VIR = [30, 60, 90] as const;
export const DESCONTOS_ANIVERSARIO = [0, 10, 15, 20] as const;

export const MESES = ["janeiro", "fevereiro", "março", "abril", "maio", "junho", "julho", "agosto", "setembro", "outubro", "novembro", "dezembro"];

export function primeiroNome(nome: string): string {
  return nome.trim().split(/\s+/)[0] ?? "";
}

export function mensagemChamarDeVolta(nome: string, loja: string, linkAgendar: string | null): string {
  const convite = linkAgendar ? `Separei um horário especial para você. É só escolher o melhor dia por aqui:\n${linkAgendar}` : "Quando quiser voltar, é só me responder aqui que eu separo um horário para você.";
  return `Oi, ${primeiroNome(nome)}! Aqui é do ${loja}. Faz um tempinho que você não vem e estamos com saudade 💖\n\n${convite}\n\nVai ser um prazer te receber de novo!`;
}

export function mensagemAniversario(nome: string, loja: string, desconto: number, linkAgendar: string | null): string {
  const presente = desconto > 0 ? `\n\nDe presente, você tem ${desconto}% de desconto em qualquer serviço este mês.` : "";
  const convite = linkAgendar ? `\n\nPara marcar, é só escolher o horário aqui:\n${linkAgendar}` : "";
  return `Oi, ${primeiroNome(nome)}! Feliz aniversário 🎉 Toda a equipe do ${loja} deseja um ano lindo para você.${presente}${convite}\n\nUm beijo e até breve!`;
}

// "25/03" -> "25/03"; aceita "2503", "25-3", "25.3". Vazio volta "". Inválido volta null.
export function normalizarAniversario(texto: string): string | null {
  const t = texto.trim();
  if (!t) return "";
  const m = t.match(/^(\d{1,2})\s*[/.\-]?\s*(\d{1,2})$/) ?? (t.length === 4 ? t.match(/^(\d{2})(\d{2})$/) : null);
  if (!m) return null;
  const dia = Number(m[1]);
  const mes = Number(m[2]);
  const max = [31, 29, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31][mes - 1];
  if (!max || dia < 1 || dia > max) return null;
  return `${String(dia).padStart(2, "0")}/${String(mes).padStart(2, "0")}`;
}

export function formatarAniversario(dia: number | null | undefined, mes: number | null | undefined): string {
  if (!dia || !mes) return "";
  return `${String(dia).padStart(2, "0")}/${String(mes).padStart(2, "0")}`;
}
