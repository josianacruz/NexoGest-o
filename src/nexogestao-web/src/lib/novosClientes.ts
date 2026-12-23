// Tela "Novos clientes" da administradora: quem se cadastrou, com que loja e se está usando.

export interface LojaDaConta {
  id: number;
  nome: string;
  ramo: string;
  dataCriacao: string;
  // Teste grátis (lojas antigas vêm como Liberada).
  testeAte?: string | null;
  bloqueada?: boolean;
  situacao?: "Liberada" | "EmTeste" | "TesteAcabou" | "Bloqueada";
  diasRestantes?: number | null;
}

export interface ContaNova {
  nome: string | null;
  email: string | null;
  telefone: string | null;
  whatsApp: string | null;
  ehAdministradora: boolean;
  cadastroEm: string | null;
  ultimoAcesso: string | null;
  // Deu sinal nos últimos 5 minutos (com o sistema aberto agora).
  onlineAgora?: boolean;
  entradas: number;
  entradasUltimos7Dias: number;
  lojas: LojaDaConta[];
}

export interface NovosClientes {
  agora: string;
  hoje: number;
  ultimos7Dias: number;
  ultimos30Dias: number;
  semLoja: number;
  onlineAgora?: number;
  total: number;
  contas: ContaNova[];
}

export type FiltroNovos = "todos" | "semana" | "semLoja" | "online";

const DIA = 24 * 60 * 60 * 1000;

// A administradora fica fora da lista: os cadastros dela são de teste.
export function filtrarContas(contas: ContaNova[], filtro: FiltroNovos, agora: Date): ContaNova[] {
  const clientes = contas.filter((c) => !c.ehAdministradora);
  if (filtro === "online") return clientes.filter((c) => c.onlineAgora);
  if (filtro === "semLoja") return clientes.filter((c) => c.lojas.length === 0);
  if (filtro === "semana") return clientes.filter((c) => c.cadastroEm && agora.getTime() - new Date(c.cadastroEm).getTime() <= 7 * DIA);
  return clientes;
}

// Situação em palavras simples, para saber quem chamar no WhatsApp.
export function situacaoDaConta(c: ContaNova, agora: Date): { texto: string; tom: "ok" | "aviso" | "neutro" } {
  if (c.onlineAgora) return { texto: "● Online agora", tom: "ok" };
  if (c.lojas.length === 0) return { texto: "Criou a conta, mas não cadastrou a loja", tom: "aviso" };
  if (!c.ultimoAcesso) return { texto: "Ainda não voltou", tom: "aviso" };
  const dias = (agora.getTime() - new Date(c.ultimoAcesso).getTime()) / DIA;
  if (dias <= 2) return { texto: "Usando", tom: "ok" };
  if (dias <= 7) return { texto: "Entrou nesta semana", tom: "neutro" };
  return { texto: "Sumiu há mais de uma semana", tom: "aviso" };
}

export function textoEntradas(n: number): string {
  if (n <= 0) return "nenhuma entrada";
  return n === 1 ? "1 entrada" : `${n} entradas`;
}

// Mensagem pronta de boas-vindas para abrir no WhatsApp.
export function linkBoasVindas(c: ContaNova): string | null {
  if (!c.whatsApp) return null;
  const loja = c.lojas[0]?.nome;
  const texto = loja
    ? `Oi! Aqui é do NexoGestão. Vi que você cadastrou a ${loja}. Posso te ajudar a começar?`
    : "Oi! Aqui é do NexoGestão. Vi que você criou sua conta. Posso te ajudar a cadastrar sua loja?";
  return `https://wa.me/${c.whatsApp}?text=${encodeURIComponent(texto)}`;
}

// Aba "Acessos": cada cadastro e cada entrada, com dia e hora.
export type TipoDeAcesso = "ContaCriada" | "LojaCadastrada" | "Login" | "AparelhoNovo" | "AcessoSuspeito";

export interface RegistroDeAcesso {
  id: number;
  tipo: TipoDeAcesso;
  data: string;
  email: string | null;
  nome: string | null;
  empresaId: number | null;
  empresaNome: string | null;
  ehAdministradora: boolean;
  // De onde veio (só a administradora vê). Cidade e estado são aproximados e podem vir vazios.
  ip?: string | null;
  aparelho?: string | null;
  cidade?: string | null;
  estado?: string | null;
  pais?: string | null;
}

export interface Contador {
  hoje: number;
  periodo: number;
}

export interface Acessos {
  agora: string;
  dias: number;
  abriramCadastro: Contador;
  contasCriadas: Contador;
  lojasCadastradas: Contador;
  entradas: Contador;
  aparelhosNovos?: Contador;
  acessosSuspeitos?: Contador;
  registros: RegistroDeAcesso[];
}

export const NOME_DO_ACESSO: Record<TipoDeAcesso, string> = {
  ContaCriada: "Criou a conta",
  LojaCadastrada: "Cadastrou a loja",
  Login: "Entrou",
  AparelhoNovo: "Entrou num aparelho novo",
  AcessoSuspeito: "Acesso suspeito",
};

// "Entradas" junta a entrada comum e a de aparelho novo. Acesso suspeito aparece sempre, mesmo escondendo a administradora.
export function filtrarAcessos(registros: RegistroDeAcesso[], tipo: TipoDeAcesso | "todos", mostrarAdministradora = false): RegistroDeAcesso[] {
  const doTipo = (r: RegistroDeAcesso) => tipo === "todos" || r.tipo === tipo || (tipo === "Login" && r.tipo === "AparelhoNovo");
  return registros.filter((r) => (mostrarAdministradora || !r.ehAdministradora || r.tipo === "AcessoSuspeito") && doTipo(r));
}

const UF: Record<string, string> = {
  acre: "AC", alagoas: "AL", amapa: "AP", amazonas: "AM", bahia: "BA", ceara: "CE", "distrito federal": "DF", "espirito santo": "ES",
  goias: "GO", maranhao: "MA", "mato grosso": "MT", "mato grosso do sul": "MS", "minas gerais": "MG", para: "PA", paraiba: "PB",
  parana: "PR", pernambuco: "PE", piaui: "PI", "rio de janeiro": "RJ", "rio grande do norte": "RN", "rio grande do sul": "RS",
  rondonia: "RO", roraima: "RR", "santa catarina": "SC", "sao paulo": "SP", sergipe: "SE", tocantins: "TO",
};

const semAcento = (t: string) => t.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim();

// "Ribeirão Preto/SP" (Brasil) ou "Lisboa, Portugal". Vazio quando a cidade não é conhecida.
export function cidadeDoAcesso(r: Pick<RegistroDeAcesso, "cidade" | "estado" | "pais">): string {
  if (!r.cidade) return "";
  const brasil = !r.pais || semAcento(r.pais) === "brazil" || semAcento(r.pais) === "brasil";
  if (brasil) {
    const uf = r.estado ? UF[semAcento(r.estado)] ?? r.estado : "";
    return uf ? `${r.cidade}/${uf}` : r.cidade;
  }
  return `${r.cidade}, ${r.pais}`;
}

// Linha de "onde": cidade, aparelho e IP, o que houver.
export function ondeFoiOAcesso(r: RegistroDeAcesso): string {
  return [cidadeDoAcesso(r), r.aparelho ?? "", r.ip ? `IP ${r.ip}` : ""].filter((p) => p.length > 0).join(" · ");
}

// Quantos de quem abriu o cadastro chegaram a criar a conta (em %), para ver se a tela está espantando gente.
export function taxaDeCadastro(abriram: number, criaram: number): number | null {
  if (abriram <= 0) return null;
  return Math.min(100, Math.round((criaram / abriram) * 100));
}
