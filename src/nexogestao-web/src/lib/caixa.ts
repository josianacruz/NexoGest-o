// Controle de caixa: tipos da API e contas pequenas usadas pelas telas (sem depender do React, para ter teste).

export interface LinhaDaForma {
  forma: string;
  valor: number;
}

export interface ResumoDoCaixa {
  quantidadeVendas: number;
  totalVendas: number;
  recebidoPorForma: LinhaDaForma[];
  totalRecebido: number;
  fiadoLancado: number;
  suprimentos: number;
  sangrias: number;
  dinheiroEsperado: number;
  totalEntradas: number;
  totalSaidas: number;
  // Descontos dados nas vendas do caixa (versão antiga da API não manda).
  descontos?: number;
}

export interface MovimentoDoCaixa {
  id: number;
  tipo: "Suprimento" | "Sangria";
  valor: number;
  descricao: string;
  usuario: string | null;
  data: string;
}

export interface VendaDoCaixa {
  id: number;
  data: string;
  total: number;
  formaPagamento: string;
  clienteNome: string | null;
  servicoNome: string | null;
}

export interface DetalheDoCaixa {
  id: number;
  aberto: boolean;
  abertoEm: string;
  abertoPor: string | null;
  valorAbertura: number;
  observacaoAbertura: string | null;
  fechadoEm: string | null;
  fechadoPor: string | null;
  valorContado: number | null;
  dinheiroEsperado: number;
  diferenca: number | null;
  observacaoFechamento: string | null;
  resumo: ResumoDoCaixa;
  movimentos: MovimentoDoCaixa[];
  vendas: VendaDoCaixa[] | null;
}

export interface EstadoDoCaixa {
  exigirCaixaAberto: boolean;
  podeConfigurar: boolean;
  aberto: DetalheDoCaixa | null;
}

export interface LinhaDoHistorico {
  id: number;
  aberto: boolean;
  abertoEm: string;
  fechadoEm: string | null;
  abertoPor: string | null;
  fechadoPor: string | null;
  valorAbertura: number;
  quantidadeVendas: number;
  totalVendas: number;
  totalRecebido: number;
  dinheiroEsperado: number;
  valorContado: number | null;
  diferenca: number | null;
}

// A API responde 409 com este código quando a venda precisa do caixa aberto.
export const CODIGO_CAIXA_FECHADO = "caixa_fechado";

export function ehCaixaFechado(corpo: unknown): boolean {
  return !!corpo && typeof corpo === "object" && (corpo as { codigo?: unknown }).codigo === CODIGO_CAIXA_FECHADO;
}

// Pode vender agora? Sem a informação (carregando ou sem rede) deixa a tela seguir: a API confere de novo.
export function vendaLiberada(estado: EstadoDoCaixa | null): boolean {
  if (!estado) return true;
  return !estado.exigirCaixaAberto || estado.aberto !== null;
}

const formatoReal = new Intl.NumberFormat("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

// Campo de dinheiro que se preenche "da direita para a esquerda", como na maquininha: 1, 10, 100 → 0,01, 0,10, 1,00.
export function digitarDinheiro(digitado: string): { texto: string; valor: number } {
  const digitos = digitado.replace(/\D/g, "").replace(/^0+/, "").slice(0, 10);
  const centavos = digitos === "" ? 0 : Number(digitos);
  const valor = centavos / 100;
  return { texto: formatoReal.format(valor), valor };
}

export function textoDeDinheiro(valor: number): string {
  return formatoReal.format(valor);
}

// Diferença entre o dinheiro contado e o que o sistema esperava, em palavras.
export function textoDaDiferenca(diferenca: number | null): { texto: string; tom: "ok" | "sobra" | "falta" } {
  if (diferenca === null || Math.abs(diferenca) < 0.005) return { texto: "Bateu certinho", tom: "ok" };
  const valor = `R$ ${formatoReal.format(Math.abs(diferenca))}`;
  return diferenca > 0 ? { texto: `Sobrou ${valor}`, tom: "sobra" } : { texto: `Faltou ${valor}`, tom: "falta" };
}

export function diferencaAoFechar(contado: number, esperado: number): number {
  return Math.round((contado - esperado) * 100) / 100;
}

// "Aberto há 3 h 20 min" para o topo da tela.
export function tempoAberto(desde: string, agora: Date = new Date()): string {
  const minutos = Math.max(0, Math.floor((agora.getTime() - new Date(desde).getTime()) / 60_000));
  if (minutos < 1) return "agora há pouco";
  if (minutos < 60) return `há ${minutos} min`;
  const horas = Math.floor(minutos / 60);
  const resto = minutos % 60;
  if (horas >= 24) return `há ${Math.floor(horas / 24)} ${Math.floor(horas / 24) === 1 ? "dia" : "dias"}`;
  return resto ? `há ${horas} h ${resto} min` : `há ${horas} h`;
}

// Dia (no horário de Brasília) em que uma data cai, como "2026-12-24".
function diaEmBrasilia(d: Date): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo", year: "numeric", month: "2-digit", day: "2-digit" }).format(d);
}

// O caixa aberto é de outro dia? (esqueceram de fechar ontem). Conta pelo dia de Brasília, não por 24 horas.
export function abertoDeOutroDia(abertoEm: string, agora: Date = new Date()): boolean {
  const aberto = new Date(abertoEm);
  if (Number.isNaN(aberto.getTime())) return false;
  return diaEmBrasilia(aberto) < diaEmBrasilia(agora);
}

// "ontem" ou "no dia 22/12", para o aviso do caixa esquecido aberto.
export function quandoAbriu(abertoEm: string, agora: Date = new Date()): string {
  const aberto = new Date(abertoEm);
  const ontem = new Date(agora.getTime() - 24 * 60 * 60 * 1000);
  if (diaEmBrasilia(aberto) === diaEmBrasilia(ontem)) return "ontem";
  return `no dia ${new Intl.DateTimeFormat("pt-BR", { timeZone: "America/Sao_Paulo", day: "2-digit", month: "2-digit" }).format(aberto)}`;
}

// Quem abriu o caixa, sem mostrar e-mail na tela (o e-mail da conta não precisa aparecer para quem está no balcão).
export function quemAbriu(abertoPor: string | null | undefined): string | null {
  const t = (abertoPor ?? "").trim();
  if (!t || t.includes("@")) return null;
  return t;
}

// Dinheiro e Pix separados no topo do caixa (o resto, como cartão, fica no resumo por forma de pagamento).
export function entrouPorForma(recebidoPorForma: readonly { forma: string; valor: number }[], forma: string): number {
  return recebidoPorForma.filter((l) => l.forma.toLowerCase() === forma.toLowerCase()).reduce((s, l) => s + l.valor, 0);
}
