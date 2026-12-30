// Menu do sistema: a lista lateral (ou gaveta "Mais" no celular) e os 4 botões fixos embaixo no celular.
// Fonte única: os dois usam a mesma regra, então o botão de baixo nunca mostra tela que o menu esconde
// (trava por ramo: cada loja só vê o que é do seu tipo de negócio).
// Sem import de outros arquivos: os testes rodam este arquivo direto no Node.
// Caixa não é módulo próprio: aparece para quem recebe no balcão (mesma regra de temCaixa em modulos.ts).
const temCaixa = (m: readonly string[]) => m.includes("Vendas") || m.includes("Comandas") || m.includes("Agenda");
// Avisos (sininho) também não é módulo: avisos da agenda, de estoque e de fiado (mesma regra de temAvisos em modulos.ts).
const temAvisos = (m: readonly string[]) => m.includes("Agenda") || m.includes("Produtos") || m.includes("Cobrancas");

export type ChaveDeAviso = "naoLidas" | "vencidas" | "interessesNovos" | "avaliacoesNovas";

export interface ItemDoMenu {
  chave: string | null; // módulo exigido (null = sempre aparece)
  rotulo: string;
  href: string;
  icone: string;
  dica?: string; // uma linha em palavras simples, embaixo do nome, para quem não sabe o que é
  aviso?: ChaveDeAviso; // número ao lado do item
}

export interface EmpresaDoMenu {
  modulos: readonly string[];
  comandasHabilitadas: boolean;
  tipoNegocio: string | null;
  papel?: string; // Dono, Gerente, Atendente, Caixa, Cozinha ou Admin
}

// O que cada função enxerga (a trava de verdade fica na API; aqui é só não mostrar o que não é dela):
// - Cozinha: só a tela da cozinha. - Caixa: vender, receber, fechar e entregas, sem gestão/divulgação.
const HREFS_DO_CAIXA = new Set(["/inicio", "/caixa", "/vendas", "/comandas", "/entregas", "/cobrancas", "/clientes"]);

// Agrupados por o que a pessoa quer fazer.
export const GRUPOS_DO_MENU: { titulo: string; itens: ItemDoMenu[] }[] = [
  {
    titulo: "Hoje",
    itens: [
      { chave: null, rotulo: "Início", href: "/inicio", icone: "🏠" },
      { chave: "Agenda", rotulo: "Agenda", href: "/agenda", icone: "📅" },
      { chave: "Avisos", rotulo: "Avisos", href: "/notificacoes", icone: "🔔", aviso: "naoLidas", dica: "O que precisa da sua atenção" },
      { chave: "Agenda", rotulo: "Avaliações", href: "/avaliacoes", icone: "📷", aviso: "avaliacoesNovas" },
      { chave: "Clientes", rotulo: "Clientes", href: "/clientes", icone: "👥" },
      { chave: "Servicos", rotulo: "Mandar preços no WhatsApp", href: "/tabela-de-servicos", icone: "📋", dica: "A lista de preços pronta para mandar às clientes" },
      { chave: "Servicos", rotulo: "Comidas e bebidas", href: "/cardapio", icone: "🥤", dica: "Café e lanchinhos que a cliente pede enquanto espera" },
    ],
  },
  {
    titulo: "Vender",
    itens: [
      { chave: "Caixa", rotulo: "Caixa", href: "/caixa", icone: "💵", dica: "O dinheiro do dia, na gaveta" },
      { chave: "Vendas", rotulo: "Vendas", href: "/vendas", icone: "🛍️" },
      { chave: "Comandas", rotulo: "Comandas", href: "/comandas", icone: "🧾" },
      { chave: "Comandas", rotulo: "Entregas", href: "/entregas", icone: "🛵", dica: "Acompanhar os pedidos que saíram" },
      { chave: "Comandas", rotulo: "Pedidos pelo site", href: "/pedidos-online", icone: "🌐", dica: "Seu cardápio no celular do cliente, com link e QR Code" },
      { chave: "Comandas", rotulo: "Cozinha", href: "/cozinha", icone: "🍳", dica: "Pedidos pra preparar, com botão Pronto" },
      { chave: "Agenda", rotulo: "Contas", href: "/contas", icone: "💳", dica: "Receber de quem foi atendida hoje" },
      { chave: "Cobrancas", rotulo: "Quem me deve", href: "/cobrancas", icone: "💰", aviso: "vencidas", dica: "Fiado: quem ficou de pagar depois" },
      { chave: "Interesses", rotulo: "Quem quer comprar", href: "/interesses", icone: "💬", aviso: "interessesNovos", dica: "Quem pediu um produto pelo link ou pelo Story" },
      { chave: "Produtos", rotulo: "Produtos", href: "/produtos", icone: "📦" },
    ],
  },
  {
    titulo: "Divulgar",
    itens: [
      { chave: "Marketing", rotulo: "Divulgação", href: "/marketing", icone: "📣", dica: "Artes e mensagens para divulgar" },
      { chave: "Afiliados", rotulo: "Afiliados", href: "/afiliados", icone: "🎥" },
    ],
  },
  {
    titulo: "Gestão",
    itens: [
      { chave: "Servicos", rotulo: "Meus serviços e preços", href: "/servicos", icone: "✂️", dica: "O que você faz, quanto custa e quanto tempo leva" },
      { chave: "Deposito", rotulo: "Depósito", href: "/deposito", icone: "🏬", dica: "O estoque de cada produto agora" },
      { chave: "Deposito", rotulo: "Cascos", href: "/deposito/cascos", icone: "🍾", dica: "Quem levou casco e falta devolver" },
      { chave: "Deposito", rotulo: "Contas a pagar", href: "/deposito/contas-a-pagar", icone: "🧾", dica: "Boletos e despesas, e o que sobra no mês" },
      { chave: "Financeiro", rotulo: "Relatórios", href: "/relatorios", icone: "📊" },
      { chave: null, rotulo: "Configurações", href: "/configuracoes", icone: "⚙️" },
    ],
  },
];

const ehSalaoDoMenu = (e: EmpresaDoMenu) => e.tipoNegocio === "Beleza";

// O item aparece para esta loja? No salão, comidas e bebidas ficam na aba Cardápio (sem "Produtos");
// "Contas" (fechar a conta do atendimento) e "Cardápio" são só do salão.
export function itemAparece(i: ItemDoMenu, e: EmpresaDoMenu): boolean {
  if (e.papel === "Cozinha") return i.href === "/cozinha" && e.comandasHabilitadas && e.modulos.includes("Comandas");
  if (e.papel === "Caixa" && !HREFS_DO_CAIXA.has(i.href)) return false;
  // Contas a pagar mexe com o dinheiro da loja: só a dona e a gerente.
  if (i.href === "/deposito/contas-a-pagar" && e.papel && !["Dono", "Gerente", "Admin"].includes(e.papel)) return false;
  const salao = ehSalaoDoMenu(e);
  if (i.chave !== null) {
    const temModulo = i.chave === "Caixa" ? temCaixa(e.modulos) : i.chave === "Avisos" ? temAvisos(e.modulos) : e.modulos.includes(i.chave);
    if (!temModulo) return false;
    if (i.chave === "Comandas" && !e.comandasHabilitadas) return false;
  }
  // Cozinha é do restaurante. O depósito tem Comandas (mesa, copão, conta aberta) e Entregas, como o card do ramo promete.
  if (i.href === "/cozinha" && e.tipoNegocio !== "Alimentacao") return false;
  // Depósito (Comércio com Comandas pela entrega): Interesses é da loja/revenda; agenda, contas,
  // cardápio e serviços são do salão/serviços; afiliados não é do depósito.
  const deposito = e.tipoNegocio === "Comercio" && e.modulos.includes("Comandas");
  if (deposito && ["/interesses", "/agenda", "/avaliacoes", "/contas", "/cardapio", "/tabela-de-servicos", "/servicos", "/afiliados"].includes(i.href)) return false;
  if (salao && i.href === "/produtos") return false;
  if (!salao && (i.href === "/contas" || i.href === "/cardapio")) return false;
  return true;
}

export function gruposVisiveis(e: EmpresaDoMenu): { titulo: string; itens: ItemDoMenu[] }[] {
  return GRUPOS_DO_MENU.map((g) => ({ titulo: g.titulo, itens: g.itens.filter((i) => itemAparece(i, e)) })).filter((g) => g.itens.length > 0);
}

const item = (href: string) => GRUPOS_DO_MENU.flatMap((g) => g.itens).find((i) => i.href === href)!;

export interface BotaoDeBaixo {
  rotulo: string;
  href: string; // pode ter ?nova=1 (abre direto a venda nova)
  icone: string;
  ativoEm: string; // caminho que acende o botão
}

// Os botões fixos embaixo no celular: Início, o dia a dia do ramo e "Mais" (que abre o menu completo).
//  - Salão: Agenda e Contas (fechar a conta de quem foi atendida).
//  - Serviços com venda: Agenda e Vender.
//  - Lanchonete/bar e depósito: Comandas, Vender e Entregas.
//  - Loja/revenda: Vender e Clientes.
// Só entra botão de tela que o menu mostra para esta loja; se faltar, entra Clientes ou Quem me deve (Cobranças).
export function botoesDeBaixo(e: EmpresaDoMenu): BotaoDeBaixo[] {
  if (e.papel === "Cozinha") return [{ rotulo: "Cozinha", href: "/cozinha", icone: "🍳", ativoEm: "/cozinha" }];
  const pode = (href: string) => itemAparece(item(href), e);
  const meio: BotaoDeBaixo[] = [];
  const limite = pode("/entregas") ? 3 : 2;
  const por = (b: BotaoDeBaixo) => {
    if (meio.length < limite && !meio.some((x) => x.ativoEm === b.ativoEm)) meio.push(b);
  };
  if (pode("/agenda")) por({ rotulo: "Agenda", href: "/agenda", icone: "📅", ativoEm: "/agenda" });
  else if (pode("/comandas")) por({ rotulo: "Comandas", href: "/comandas", icone: "🧾", ativoEm: "/comandas" });
  if (pode("/vendas")) por({ rotulo: "Vender", href: "/vendas?nova=1", icone: "🛍️", ativoEm: "/vendas" });
  else if (pode("/contas")) por({ rotulo: "Contas", href: "/contas", icone: "💳", ativoEm: "/contas" });
  if (pode("/entregas")) por({ rotulo: "Entregas", href: "/entregas", icone: "🛵", ativoEm: "/entregas" });
  if (pode("/clientes")) por({ rotulo: "Clientes", href: "/clientes", icone: "👥", ativoEm: "/clientes" });
  if (pode("/cobrancas")) por({ rotulo: "Quem me deve", href: "/cobrancas", icone: "💰", ativoEm: "/cobrancas" });
  return [{ rotulo: "Início", href: "/inicio", icone: "🏠", ativoEm: "/inicio" }, ...meio];
}
