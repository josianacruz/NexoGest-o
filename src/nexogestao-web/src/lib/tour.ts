// Tour guiado do primeiro acesso: um passo por tela, na ordem que faz sentido para cada tipo de negócio.
// Cada passo abre a tela de verdade (href) e destaca o item do menu. Só entram telas que a empresa tem ligadas,
// seguindo as mesmas regras do menu lateral (ShellSuave): Produtos some no salão, Contas é só do salão e
// Comandas depende do interruptor das Configurações.
// Nenhum passo leva a uma tela trancada: além das regras do menu, cada tela passa pela mesma trava de porta que o
// sistema usa ao abrir um endereço (podeAbrirRota, em lib/modulos.ts, que o TourGuiado passa em podeAbrir).
// O "já vi o tour" fica guardado neste aparelho (localStorage), por empresa. Não vai para o servidor.

export interface PassoDoTour {
  id: string;
  href: string; // tela que o passo abre
  modulo: string | null; // módulo exigido (null = sempre aparece)
  icone: string;
  titulo: string;
  texto: string;
  dica?: string;
}

export interface EmpresaDoTour {
  modulos: string[];
  comandasHabilitadas: boolean;
  nicho?: string;
  tipoNegocio: string | null; // Beleza, Alimentacao, Comercio, Servicos, Saude (ou null em empresa antiga)
}

type Tipo = "Beleza" | "Alimentacao" | "Comercio" | "Servicos" | "Outro";

function tipoDe(tipoNegocio: string | null): Tipo {
  if (tipoNegocio === "Saude") return "Beleza"; // saúde usa as telas do salão
  if (tipoNegocio === "Beleza" || tipoNegocio === "Alimentacao" || tipoNegocio === "Comercio" || tipoNegocio === "Servicos") return tipoNegocio;
  return "Outro";
}

const quemAtende: Record<Tipo, string> = {
  Beleza: "suas clientes",
  Alimentacao: "seus clientes",
  Comercio: "seus clientes",
  Servicos: "seus clientes",
  Outro: "seus clientes",
};

// Textos curtos, em palavras do dia a dia. Alguns mudam conforme o tipo de negócio.
// O que cada ramo encontra em Divulgação (a tela /marketing). Nada de outro ramo no texto.
const O_QUE_TEM_NO_MARKETING: Record<Tipo, string> = {
  Beleza: "promoções, tabela de serviços, aniversariantes e um jeito de chamar de volta quem sumiu",
  Alimentacao: "promoções e o cardápio",
  Comercio: "promoções e o Story dos seus produtos",
  Servicos: "promoções e a tabela de serviços",
  Outro: "promoções e novidades",
};

function todosOsPassos(tipo: Tipo): Record<string, PassoDoTour> {
  const clientes = quemAtende[tipo];
  return {
    inicio: {
      id: "inicio",
      href: "/inicio",
      modulo: null,
      icone: "🏠",
      titulo: "Bem-vindo ao NexoGestão!",
      texto: "Vamos dar uma volta rápida pelas telas que você mais vai usar. Esta é a tela Início: ela mostra o seu dia e tem atalhos para o que você faz toda hora.",
      dica: "Toque em Próximo para seguir, Voltar para rever ou Pular para sair. Dá para ver de novo quando quiser no botão Tutorial, lá em cima.",
    },
    agenda: {
      id: "agenda",
      href: "/agenda",
      modulo: "Agenda",
      icone: "📅",
      titulo: "Agenda",
      texto: "Aqui ficam os horários marcados de cada dia. Toque em Novo agendamento ou num horário livre para marcar alguém.",
      dica: `Nas configurações da agenda tem um link para ${clientes} marcarem horário sozinhos, sem senha.`,
    },
    servicos: {
      id: "servicos",
      href: "/servicos",
      modulo: "Servicos",
      icone: "✂️",
      titulo: "Meus serviços e preços",
      texto: "Cadastre o que você faz, com preço e quanto tempo leva. A agenda usa esse tempo para achar os horários livres.",
      dica: tipo === "Beleza" ? "Marque 📷 Foto antes no serviço em que a cliente precisa mandar foto do cabelo antes de saber o preço." : "Desmarque o agendamento pelo link nos serviços que só você marca.",
    },
    tabela: {
      id: "tabela",
      href: "/tabela-de-servicos",
      modulo: "Servicos",
      icone: "📋",
      titulo: "Mandar preços no WhatsApp",
      texto: `É a sua tabela de preços pronta para mandar para ${clientes}, pelo WhatsApp, como imagem, PDF ou link.`,
      dica: "No Início, em Mandar para a cliente, você copia o link e a tabela com um toque.",
    },
    cardapio: {
      id: "cardapio",
      href: "/cardapio",
      modulo: "Servicos",
      icone: "🥤",
      titulo: "Comidas e bebidas",
      texto: "Monte as comidas e bebidas que você oferece no salão, como café, água e lanchinhos.",
    },
    avaliacoes: {
      id: "avaliacoes",
      href: "/avaliacoes",
      modulo: "Agenda",
      icone: "📷",
      titulo: "Avaliações por foto",
      texto: "Quando uma cliente manda foto antes de marcar, o pedido aparece aqui. Você olha a foto e responde com o preço.",
      dica: "O número ao lado do item no menu mostra quantas fotos estão esperando você.",
    },
    contas: {
      id: "contas",
      href: "/contas",
      modulo: "Agenda",
      icone: "💳",
      titulo: "Contas de hoje",
      texto: "Cada atendimento do dia vira uma conta. Ponha o que a cliente consumiu e toque em Fechar conta quando ela for pagar.",
      dica: "Chegou alguém sem horário? Use Nova conta.",
    },
    caixa: {
      id: "caixa",
      href: "/caixa",
      modulo: "Caixa",
      icone: "💵",
      titulo: "Caixa",
      texto: "Comece o dia aqui: toque em Abrir caixa e diga quanto tem de troco na gaveta. Durante o dia, registre o dinheiro que entra ou sai sem ser venda.",
      dica: "No fim do dia, toque em Fechar caixa e conte a gaveta. O sistema mostra se sobrou ou faltou dinheiro.",
    },
    historicoCaixa: {
      id: "historicoCaixa",
      href: "/caixa/historico",
      modulo: "Caixa",
      icone: "🗂️",
      titulo: "Histórico de caixas",
      texto: "Cada caixa fechado fica guardado aqui. Toque em um para ver o que entrou, o que saiu e a conta do dinheiro.",
      dica: "Para chegar aqui, toque em Histórico na tela do Caixa.",
    },
    produtos: {
      id: "produtos",
      href: "/produtos",
      modulo: "Produtos",
      icone: "📦",
      titulo: tipo === "Alimentacao" ? "Produtos (o seu cardápio)" : "Produtos",
      texto: tipo === "Alimentacao" ? "Cadastre lanches, pratos e bebidas com preço e foto. É daqui que saem os itens das comandas e das vendas." : "Cadastre o que você vende, com preço, foto e quanto tem em estoque. É daqui que saem os itens das vendas.",
      // O Story do produto leva ao link de "tenho interesse" (módulo Interesses, só da loja).
      dica: tipo === "Comercio" ? "Com um produto pronto, dá para criar um Story para divulgar no Instagram." : undefined,
    },
    comandas: {
      id: "comandas",
      href: "/comandas",
      modulo: "Comandas",
      icone: "🧾",
      titulo: "Comandas",
      texto: "Abra uma comanda para cada mesa ou cliente com + Abrir comanda e vá pondo os pedidos. No fim, toque em Fechar comanda e escolha como foi pago.",
      dica: "Se o cliente for pagar depois, feche no fiado: a conta vai para Quem me deve.",
    },
    vendas: {
      id: "vendas",
      href: "/vendas",
      modulo: "Vendas",
      icone: "🛍️",
      titulo: "Vendas",
      texto: "Para vender na hora: toque em Nova venda, escolha os produtos e a forma de pagamento (dinheiro, Pix, cartão ou fiado).",
      dica: "Embaixo fica o histórico de tudo o que já foi vendido.",
    },
    interesses: {
      id: "interesses",
      href: "/interesses",
      modulo: "Interesses",
      icone: "💬",
      titulo: "Quem quer comprar",
      texto: "Quando alguém pede um produto pelo link que você divulgou, o pedido aparece aqui. Você reserva, marca como vendido ou como perdido.",
    },
    clientes: {
      id: "clientes",
      href: "/clientes",
      modulo: "Clientes",
      icone: "👥",
      titulo: "Clientes",
      texto: `Aqui fica a lista de ${clientes}, com telefone e o que cada um deve. Toque em Novo cliente para cadastrar.`,
      dica: "Pelo cartão do cliente você chama no WhatsApp com um toque.",
    },
    cobrancas: {
      id: "cobrancas",
      href: "/cobrancas",
      modulo: "Cobrancas",
      icone: "💰",
      titulo: "Quem me deve",
      texto: "Tudo o que ficou para pagar depois (fiado) aparece aqui, com o dia de vencer. Quando receber, toque em Registrar pagamento.",
      dica: "As vencidas ficam em vermelho, e dá para cobrar pelo WhatsApp com a mensagem pronta.",
    },
    marketing: {
      id: "marketing",
      href: "/marketing",
      modulo: "Marketing",
      icone: "📣",
      titulo: "Divulgação",
      texto: `Crie artes e mensagens prontas para divulgar: ${O_QUE_TEM_NO_MARKETING[tipo]}.`,
    },
    relatorios: {
      id: "relatorios",
      href: "/relatorios",
      modulo: "Financeiro",
      icone: "📊",
      titulo: "Relatórios",
      texto: "Veja quanto você vendeu, quanto já recebeu, quanto falta receber e o que mais sai, no período que escolher.",
    },
    configuracoes: {
      id: "configuracoes",
      href: "/configuracoes",
      modulo: null,
      icone: "⚙️",
      titulo: "Configurações",
      texto: "Ponha o nome da sua loja e o seu WhatsApp. Aqui também dá para trocar entre o modo claro e o escuro.",
    },
    fim: {
      id: "fim",
      href: "/inicio",
      modulo: null,
      icone: "🎉",
      titulo: "Pronto, é só começar!",
      texto: "Esse foi o passeio. Se esquecer alguma coisa, toque em Tutorial, lá em cima, para ver tudo de novo.",
    },
  };
}

// Ordem das telas por tipo de negócio: primeiro o que a pessoa faz para começar a usar.
const ORDEM: Record<Tipo, string[]> = {
  Beleza: ["inicio", "servicos", "agenda", "avaliacoes", "tabela", "cardapio", "caixa", "historicoCaixa", "contas", "clientes", "cobrancas", "marketing", "relatorios", "configuracoes", "fim"],
  Alimentacao: ["inicio", "produtos", "caixa", "historicoCaixa", "comandas", "vendas", "cobrancas", "clientes", "marketing", "relatorios", "configuracoes", "fim"],
  Comercio: ["inicio", "produtos", "caixa", "historicoCaixa", "vendas", "interesses", "clientes", "cobrancas", "marketing", "relatorios", "configuracoes", "fim"],
  Servicos: ["inicio", "servicos", "agenda", "clientes", "caixa", "historicoCaixa", "vendas", "cobrancas", "marketing", "relatorios", "configuracoes", "fim"],
  Outro: ["inicio", "servicos", "agenda", "produtos", "caixa", "historicoCaixa", "comandas", "vendas", "interesses", "clientes", "cobrancas", "marketing", "relatorios", "configuracoes", "fim"],
};

// O passo aparece só se a tela aparece no menu desta empresa (mesmas regras do ShellSuave).
function telaLigada(passo: PassoDoTour, empresa: EmpresaDoTour, podeAbrir: (href: string) => boolean): boolean {
  const ehSalao = empresa.tipoNegocio === "Beleza" || empresa.tipoNegocio === "Saude";
  if (passo.href === "/produtos" && ehSalao) return false;
  if (passo.href === "/contas" && !ehSalao) return false;
  // Cardápio de comidas e bebidas é só do salão de beleza (as outras lojas usam a Tabela de serviços).
  if (passo.href === "/cardapio" && empresa.tipoNegocio !== "Beleza") return false;
  if (!podeAbrir(passo.href)) return false;
  if (passo.modulo === null) return true;
  // Caixa não é um módulo próprio: aparece para quem recebe no balcão (mesma regra de temCaixa em lib/modulos.ts).
  if (passo.modulo === "Caixa") return ["Vendas", "Comandas", "Agenda"].some((m) => empresa.modulos.includes(m));
  if (!empresa.modulos.includes(passo.modulo)) return false;
  if (passo.modulo === "Comandas" && !empresa.comandasHabilitadas) return false;
  return true;
}

export function passosDoTour(empresa: EmpresaDoTour, podeAbrir: (href: string) => boolean = () => true): PassoDoTour[] {
  const tipo = tipoDe(empresa.tipoNegocio);
  const todos = todosOsPassos(tipo);
  const passos = ORDEM[tipo].map((id) => todos[id]).filter((p) => telaLigada(p, empresa, podeAbrir));
  // O último passo lembra por quais telas a pessoa passou.
  const vistas = telasDoTreino(passos).map((p) => ROTULO_NO_MENU[p.href]);
  // A dica cabe no celular (até 160 letras): com muitas telas, diz quantas foram e cita as primeiras.
  const resumo = (v: string[]) => {
    const todas = `Você conheceu: ${v.join(", ")}.`;
    if (todas.length <= 160) return todas;
    let n = v.length;
    while (n > 1 && `Você conheceu ${v.length} telas: ${v.slice(0, n).join(", ")} e mais ${v.length - n}.`.length > 160) n--;
    return `Você conheceu ${v.length} telas: ${v.slice(0, n).join(", ")} e mais ${v.length - n}.`;
  };
  return passos.map((p) => (p.id === "fim" && vistas.length > 0 ? { ...p, dica: resumo(vistas) } : p));
}

// Guardado por empresa, neste aparelho.
export const chaveTourVisto = (empresaId: number) => `nexo_tour_visto_${empresaId}`;

// Abre sozinho só para quem usa o sistema de verdade, depois de escolher o tipo de negócio e se ainda não viu.
// A administradora (suporte) nunca recebe o tour sozinho: ela abre pelo botão Tutorial quando quiser.
export function deveAbrirSozinho(estado: { ehAdmin: boolean; precisaEscolherTipo: boolean; jaViu: boolean }): boolean {
  return !estado.ehAdmin && !estado.precisaEscolherTipo && !estado.jaViu;
}

// Nome do item no menu lateral, para o celular (onde o menu fica escondido no botão ☰).
const ROTULO_NO_MENU: Record<string, string> = {
  "/inicio": "Início",
  "/agenda": "Agenda",
  "/avaliacoes": "Avaliações",
  "/clientes": "Clientes",
  "/tabela-de-servicos": "Mandar preços no WhatsApp",
  "/cardapio": "Comidas e bebidas",
  "/vendas": "Vendas",
  "/comandas": "Comandas",
  "/contas": "Contas",
  "/caixa": "Caixa",
  "/caixa/historico": "Caixa › Histórico",
  "/cobrancas": "Quem me deve",
  "/interesses": "Quem quer comprar",
  "/produtos": "Produtos",
  "/marketing": "Divulgação",
  "/servicos": "Meus serviços e preços",
  "/relatorios": "Relatórios",
  "/configuracoes": "Configurações",
};

export function rotuloNoMenu(passo: PassoDoTour): string | null {
  if (passo.id === "fim") return null;
  return ROTULO_NO_MENU[passo.href] ?? null;
}

// Treinamento por tela: cada tela do menu tem o seu tutorial curto (o botão ▶ ao lado do item). O que já foi visto
// ganha um ✓ e conta em "Treinamento: X/Y concluídos". Início e o passo final não contam, porque não são telas de trabalho.
// O histórico de caixas não tem item no menu (abre pelo botão Histórico do Caixa), então não tem ▶ e não conta.
const FORA_DO_TREINO = new Set(["inicio", "fim", "historicoCaixa"]);
export function telasDoTreino(passos: PassoDoTour[]): PassoDoTour[] {
  return passos.filter((p) => !FORA_DO_TREINO.has(p.id));
}

export const chaveTreino = (empresaId: number) => `nexo_treino_${empresaId}`;

// Lê a lista guardada sem quebrar com valor estragado.
export function lerFeitos(texto: string | null): string[] {
  if (!texto) return [];
  try {
    const v = JSON.parse(texto);
    return Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : [];
  } catch {
    return [];
  }
}

export function marcarFeito(feitos: string[], id: string): string[] {
  return feitos.includes(id) ? feitos : [...feitos, id];
}

export function resumoDoTreino(passos: PassoDoTour[], feitos: string[]): { feitos: number; total: number; porcento: number } {
  const telas = telasDoTreino(passos);
  const n = telas.filter((p) => feitos.includes(p.id)).length;
  return { feitos: n, total: telas.length, porcento: telas.length ? Math.round((n / telas.length) * 100) : 0 };
}

// Barra de progresso (0 a 100) e o texto "Passo X de Y".
export function progresso(indice: number, total: number): { porcento: number; texto: string } {
  if (total <= 0) return { porcento: 0, texto: "" };
  const i = Math.min(Math.max(indice, 0), total - 1);
  return { porcento: Math.round(((i + 1) / total) * 100), texto: `Passo ${i + 1} de ${total}` };
}
