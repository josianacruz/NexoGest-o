// "Contas de hoje" do salão: cada horário do dia tem a sua conta, mais as contas de quem chegou sem horário.
export interface ItemDaConta {
  id: number;
  produtoId: number;
  nome: string;
  quantidade: number;
  precoUnitario: number;
}

export interface ContaDoDia {
  id: number;
  nome: string;
  agendamentoId: number | null;
  clienteId?: number | null;
  telefone?: string | null; // WhatsApp da cliente, para mandar o link do Pix
  hora: string;
  servicoNome: string | null;
  valorServico: number;
  itens: ItemDaConta[];
  total: number;
  fechada: boolean;
  formaPagamento: string | null;
}

// O que a API aceita e o texto do botão. Quatro botões: a dona escolhe como a cliente pagou com um toque.
export const FORMAS_DE_PAGAR = [
  { valor: "pix", rotulo: "Pix" },
  { valor: "dinheiro", rotulo: "Dinheiro" },
  { valor: "credito", rotulo: "Crédito" },
  { valor: "debito", rotulo: "Débito" },
] as const;

// Abertas primeiro, na ordem do horário; as fechadas vão para o fim.
export function ordenarContas(contas: ContaDoDia[]): ContaDoDia[] {
  return [...contas].sort((a, b) => (a.fechada === b.fechada ? a.hora.localeCompare(b.hora) : a.fechada ? 1 : -1));
}

export function resumoDoDia(contas: ContaDoDia[]) {
  const fechadas = contas.filter((c) => c.fechada);
  return { abertas: contas.length - fechadas.length, recebido: Math.round(fechadas.reduce((s, c) => s + c.total, 0) * 100) / 100 };
}
