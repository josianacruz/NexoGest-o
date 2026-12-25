// Lista dos relatórios do estoque e do depósito. Cada um abre a sua própria tela: primeiro os filtros (produto, De, Até),
// depois Buscar traz o resultado. A Ficha Kardex vale para qualquer loja com Produtos; os outros pedem o Depósito ligado.

export interface DefinicaoRelatorio {
  tipo: string;
  nome: string;
  descricao: string;
  icone: string;
  usaPeriodo: boolean;
  pedeProduto?: boolean;
  soDeposito: boolean;
}

export const RELATORIOS_DO_ESTOQUE: DefinicaoRelatorio[] = [
  { tipo: "kardex", nome: "Ficha Kardex", descricao: "Tudo que entrou e saiu de um produto", icone: "📦", usaPeriodo: true, pedeProduto: true, soDeposito: false },
  { tipo: "estoque", nome: "Estoque atual", descricao: "Quanto tem de cada produto e quanto vale", icone: "🗃️", usaPeriodo: false, soDeposito: true },
  { tipo: "estoque-baixo", nome: "Estoque baixo", descricao: "O que chegou no mínimo ou ficou negativo", icone: "⚠️", usaPeriodo: false, soDeposito: true },
  { tipo: "entradas", nome: "Entradas", descricao: "Mercadoria que entrou, com fornecedor e nota", icone: "⬇️", usaPeriodo: true, soDeposito: true },
  { tipo: "saidas", nome: "Saídas", descricao: "Mercadoria que saiu sem ser venda", icone: "⬆️", usaPeriodo: true, soDeposito: true },
  { tipo: "perdas", nome: "Perdas e avarias", descricao: "Quebrou, venceu ou se perdeu", icone: "💔", usaPeriodo: true, soDeposito: true },
  { tipo: "historico", nome: "Histórico", descricao: "Todas as movimentações do estoque", icone: "📜", usaPeriodo: true, soDeposito: true },
  { tipo: "balanco", nome: "Balanço mensal", descricao: "Inventários aprovados, faltas e sobras", icone: "⚖️", usaPeriodo: true, soDeposito: true },
  { tipo: "divergencias", nome: "Divergências", descricao: "Produtos que não bateram na contagem", icone: "🔍", usaPeriodo: true, soDeposito: true },
  { tipo: "conferencia", nome: "Conferência do saldo", descricao: "O saldo bate com o histórico?", icone: "✅", usaPeriodo: false, soDeposito: true },
  { tipo: "cascos-pendentes", nome: "Cascos com os clientes", descricao: "Quem está com casco e a garantia", icone: "🍾", usaPeriodo: false, soDeposito: true },
  { tipo: "cascos-movimentos", nome: "Cascos que saíram e voltaram", descricao: "Cada vez que levaram ou devolveram", icone: "🔁", usaPeriodo: true, soDeposito: true },
  { tipo: "contas-a-pagar", nome: "Contas a pagar", descricao: "Pagas, em aberto e atrasadas, pelo vencimento", icone: "🧾", usaPeriodo: true, soDeposito: true },
  { tipo: "fiado", nome: "Fiado por cliente", descricao: "Quem deve, o limite e o que atrasou", icone: "📒", usaPeriodo: false, soDeposito: true },
  { tipo: "notas-fornecedor", nome: "Notas do fornecedor", descricao: "Notas que entraram pelo XML", icone: "📄", usaPeriodo: true, soDeposito: true },
];

export function relatorioDoTipo(tipo: string): DefinicaoRelatorio | undefined {
  return RELATORIOS_DO_ESTOQUE.find((r) => r.tipo === tipo);
}

// Quais relatórios a loja vê: só a dona, a gerente (ou a administradora) e com Produtos; os do depósito pedem o Depósito.
export function relatoriosDaLoja(modulos: string[], papel: string): DefinicaoRelatorio[] {
  if (!["Dono", "Gerente", "Admin"].includes(papel) || !modulos.includes("Produtos")) return [];
  const temDeposito = modulos.includes("Deposito");
  return RELATORIOS_DO_ESTOQUE.filter((r) => !r.soDeposito || temDeposito);
}
