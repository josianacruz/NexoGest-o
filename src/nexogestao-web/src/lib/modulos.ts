// Configuração central dos módulos do sistema — o Nav (e qualquer outra tela
// que precise saber quais módulos existem) usa isto em vez de listas soltas.
// Os nomes das chaves batem com o enum `Modulo` do backend.

export interface ModuloMenu {
  chave: string;
  label: string;
  href: string;
}

// Ordem pensada pro fluxo mais comum primeiro (Produtos → Interesses → Vendas
// → Cobranças); Clientes fica por último porque dá pra achar/cadastrar cliente
// direto na hora de vender, sem precisar de destaque no menu. "Financeiro" é o
// módulo já existente no backend — a tela que ele liga é a de Relatórios.
export const MODULOS_MENU: ModuloMenu[] = [
  { chave: "Produtos", label: "Produtos", href: "/produtos" },
  { chave: "Interesses", label: "Interesses", href: "/interesses" },
  { chave: "Vendas", label: "Vendas", href: "/vendas" },
  { chave: "Comandas", label: "Comandas", href: "/comandas" },
  { chave: "Agenda", label: "Agenda", href: "/agenda" },
  { chave: "Servicos", label: "Serviços", href: "/servicos" },
  { chave: "Cobrancas", label: "Cobranças", href: "/cobrancas" },
  { chave: "Financeiro", label: "📊 Relatórios", href: "/relatorios" },
  { chave: "Marketing", label: "Marketing", href: "/marketing" },
  { chave: "Afiliados", label: "🎥 Afiliados", href: "/afiliados" },
  { chave: "Deposito", label: "🏬 Depósito", href: "/deposito" },
  { chave: "Clientes", label: "Clientes", href: "/clientes" },
];

export function temModulo(modulosHabilitados: string[], chave: string): boolean {
  return modulosHabilitados.includes(chave);
}

// Qual módulo cada tela exige. É a "chave da porta": se a empresa não tem o módulo ligado, a tela não abre nem
// digitando o endereço (antes o menu escondia, mas o endereço direto abria a tela de outro nicho).
// A ordem importa: o endereço mais específico vem antes (ex.: /marketing/cardapio antes de /marketing).
// Telas que não estão aqui (Início, Configurações, Administração) aparecem para todos.
export const ROTAS_DOS_MODULOS: { prefixo: string; modulo: string }[] = [
  { prefixo: "/marketing/cardapio", modulo: "Produtos" },
  { prefixo: "/marketing/tabela-servicos", modulo: "Servicos" },
  { prefixo: "/marketing/story-servico", modulo: "Servicos" },
  { prefixo: "/marketing/horario-disponivel", modulo: "Agenda" },
  { prefixo: "/marketing/chamar-de-volta", modulo: "ChamarDeVolta" },
  { prefixo: "/marketing/aniversariantes", modulo: "Clientes" },
  { prefixo: "/marketing", modulo: "Marketing" },
  { prefixo: "/produtos", modulo: "Produtos" },
  { prefixo: "/tabela-de-servicos", modulo: "Servicos" },
  { prefixo: "/cardapio", modulo: "Servicos" },
  { prefixo: "/interesses", modulo: "Interesses" },
  { prefixo: "/vendas", modulo: "Vendas" },
  { prefixo: "/comandas", modulo: "Comandas" },
  { prefixo: "/pedidos-online", modulo: "Comandas" },
  { prefixo: "/entregas", modulo: "Comandas" },
  { prefixo: "/cozinha", modulo: "Comandas" },
  { prefixo: "/agenda", modulo: "Agenda" },
  { prefixo: "/contas", modulo: "Agenda" },
  { prefixo: "/avaliacoes", modulo: "Agenda" },
  { prefixo: "/servicos", modulo: "Servicos" },
  { prefixo: "/cobrancas", modulo: "Cobrancas" },
  { prefixo: "/relatorios", modulo: "Financeiro" },
  { prefixo: "/afiliados", modulo: "Afiliados" },
  { prefixo: "/deposito", modulo: "Deposito" },
  { prefixo: "/clientes", modulo: "Clientes" },
];

export function moduloDaRota(caminho: string): string | null {
  const achada = ROTAS_DOS_MODULOS.find((r) => caminho === r.prefixo || caminho.startsWith(r.prefixo + "/"));
  return achada?.modulo ?? null;
}

// A tela pode abrir para esta empresa? Comandas também dependem do interruptor "comandas" das Configurações,
// e a arte de cardápio é só do ramo de comida (nicho Alimentos).
// acessoTotal = administradora máster (e-mail em Admin__Emails) fora do "Ver como a cliente": abre TUDO, de qualquer
// nicho, para testar e dar suporte. As clientes continuam com as portas fechadas.
// Caixa não é um módulo próprio: aparece para quem recebe no balcão (venda, comanda ou, no salão, a conta do atendimento).
export function temCaixa(modulos: string[]): boolean {
  return modulos.includes("Vendas") || modulos.includes("Comandas") || modulos.includes("Agenda");
}

// Avisos (o sininho) não é um módulo próprio: tem avisos da agenda (quem tem Agenda) e avisos de estoque
// (quem tem Produtos). A API só manda a cada loja os avisos dos módulos dela.
// Sininho: avisos da agenda (Agenda), de estoque (Produtos) e de fiado vencendo ou vencido (Cobrancas).
export function temAvisos(modulos: string[]): boolean {
  return modulos.includes("Agenda") || modulos.includes("Produtos") || modulos.includes("Cobrancas");
}

type EmpresaDaPorta = { modulos: string[]; comandasHabilitadas: boolean; nicho: string; tipoNegocio?: string | null };

export function podeAbrirRota(caminho: string, empresa: EmpresaDaPorta, acessoTotal = false): boolean {
  if (acessoTotal) return true;
  if (caminho === "/caixa" || caminho.startsWith("/caixa/")) return temCaixa(empresa.modulos);
  if (caminho === "/notificacoes" || caminho.startsWith("/notificacoes/")) return temAvisos(empresa.modulos);
  const modulo = moduloDaRota(caminho);
  if (modulo === null) return true;
  if (!empresa.modulos.includes(modulo)) return false;
  if (modulo === "Comandas" && !empresa.comandasHabilitadas) return false;
  if (caminho.startsWith("/marketing/cardapio") && empresa.nicho !== "Alimentos") return false;
  // Aniversariantes é do salão (o aniversário só é pedido no cadastro da cliente do salão).
  if (caminho.startsWith("/marketing/aniversariantes") && empresa.tipoNegocio && !["Beleza", "Saude"].includes(empresa.tipoNegocio)) return false;
  return true;
}

// Tela que a empresa não tem: em vez de mostrar uma tela trancada, volta para o Início (sempre aberto para todos).
// Acontece ao digitar um endereço de outro tipo de negócio, ao abrir um link antigo ou quando a administradora marca
// "Ver como a cliente" estando numa tela que a cliente não tem.
export function destinoSeFechada(caminho: string, empresa: EmpresaDaPorta, acessoTotal = false): string | null {
  return podeAbrirRota(caminho, empresa, acessoTotal) ? null : "/inicio";
}

// Empresas podem guardar "Nome | tagline" no próprio campo Nome (sem precisar
// de coluna nova) — usado em Nav e nas páginas públicas de Story/Interesse.
export function separarNomeEslogan(nomeEmpresa: string): { nome: string; slogan: string | null } {
  const [nome, slogan] = nomeEmpresa.split(" | ");
  return { nome, slogan: slogan ?? null };
}
