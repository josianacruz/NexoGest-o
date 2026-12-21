// Textos da página inicial (o site que a pessoa vê antes de criar a conta).
//
// Cada recurso diz de qual módulo depende. O teste testes/landing.test.mjs confere que todo recurso anunciado num
// tipo de negócio existe mesmo nesse tipo (mesma lista de PerfisDeAcesso, no servidor). Assim a página nunca promete
// uma tela que a pessoa não vai encontrar depois do cadastro.
//
// Regra para quem mexer aqui: só anunciar o que o sistema faz hoje. Nada de depoimento, número de clientes ou preço
// inventado. Mensagem de WhatsApp é sempre "pronta para enviar": o sistema abre o WhatsApp e quem envia é a dona.

export type PerfilDaLanding = "Salao" | "Alimentacao" | "Loja" | "ServicosGerais";

export interface RecursoDaLanding {
  icone: string;
  titulo: string;
  texto: string;
  // Módulo do servidor que mostra essa tela (Agenda, Servicos, Clientes, Cobrancas, Marketing, Financeiro, Produtos,
  // Vendas, Comandas, Interesses).
  modulo: string;
}

export interface NichoDaLanding {
  perfil: PerfilDaLanding;
  // Palavra que vai no endereço do cadastro (/cadastro?tipo=salao) para já deixar o tipo escolhido.
  parametro: string;
  nome: string;
  icone: string;
  publico: string;
  resumo: string;
  recursos: RecursoDaLanding[];
}

const RELATORIOS: RecursoDaLanding = {
  icone: "📊",
  titulo: "Relatórios do mês",
  texto: "Quanto entrou no período e de que forma você recebeu.",
  modulo: "Financeiro",
};

export const NICHOS_DA_LANDING: NichoDaLanding[] = [
  {
    perfil: "Salao",
    parametro: "salao",
    nome: "Salões e beleza",
    icone: "💇‍♀️",
    publico: "Salão, barbearia, estética, manicure",
    resumo: "A cliente marca sozinha pelo seu link, manda foto do cabelo quando o serviço pede, e você divulga com arte pronta.",
    recursos: [
      {
        icone: "📅",
        titulo: "Agenda online pelo seu link",
        texto: "A cliente escolhe o serviço, o dia e o horário em 3 passos, pelo celular. O horário já aparece na sua agenda.",
        modulo: "Agenda",
      },
      {
        icone: "📸",
        titulo: "Avaliação por foto antes do preço",
        texto: "Em serviços como mechas e química, a cliente manda fotos do cabelo com dicas de como tirar. Você responde o valor e ela marca pelo link.",
        modulo: "Agenda",
      },
      {
        icone: "🍰",
        titulo: "Cardápio do salão",
        texto: "Seus serviços e também comidas e bebidas num lugar só, com arte pronta para mandar no WhatsApp.",
        modulo: "Servicos",
      },
      {
        icone: "⏰",
        titulo: "Lembrete de amanhã",
        texto: "Mostra quem tem horário amanhã e abre o WhatsApp com a mensagem pronta. Um toque por cliente.",
        modulo: "Agenda",
      },
      {
        icone: "🎂",
        titulo: "Aniversariantes do mês",
        texto: "A lista de quem faz aniversário, com mensagem e presente prontos para enviar.",
        modulo: "Clientes",
      },
      {
        icone: "📣",
        titulo: "Divulgar promoção e horário vago",
        texto: "Monte a arte de um serviço em promoção ou de um horário que vagou e mande para as clientes.",
        modulo: "Marketing",
      },
      {
        icone: "💳",
        titulo: "Clientes e cobranças",
        texto: "O histórico de cada cliente, quem ainda deve e a cobrança pronta no WhatsApp.",
        modulo: "Cobrancas",
      },
      RELATORIOS,
    ],
  },
  {
    perfil: "Alimentacao",
    parametro: "alimentacao",
    nome: "Alimentação",
    icone: "🍔",
    publico: "Lanchonete, restaurante, marmitaria, doceria",
    resumo: "Comandas, vendas rápidas no balcão, estoque e o cardápio pronto para postar.",
    recursos: [
      {
        icone: "🧾",
        titulo: "Comandas",
        texto: "Anote o pedido de cada cliente numa comanda e feche a conta quando ele for embora.",
        modulo: "Comandas",
      },
      {
        icone: "🛒",
        titulo: "Vendas em poucos toques",
        texto: "Pix, dinheiro, cartão ou fiado. O que falta pagar fica anotado no nome do cliente.",
        modulo: "Vendas",
      },
      {
        icone: "📦",
        titulo: "Produtos e estoque",
        texto: "Cadastre com foto e preço, e veja quando um produto está acabando.",
        modulo: "Produtos",
      },
      {
        icone: "🍟",
        titulo: "Arte do cardápio",
        texto: "Gere a imagem do cardápio com os seus produtos para postar ou mandar no WhatsApp.",
        modulo: "Produtos",
      },
      {
        icone: "📣",
        titulo: "Arte de promoção",
        texto: "Preço, foto e frase de destaque numa arte pronta para divulgar.",
        modulo: "Marketing",
      },
      {
        icone: "💸",
        titulo: "Fiado e cobranças",
        texto: "Veja quem deve e quanto, e mande a cobrança pronta no WhatsApp.",
        modulo: "Cobrancas",
      },
      RELATORIOS,
    ],
  },
  {
    perfil: "Loja",
    parametro: "varejo",
    nome: "Lojas e revenda",
    icone: "🛍️",
    publico: "Loja, semijoias, roupas, revenda",
    resumo: "Seus produtos com foto, o Story com link para a cliente pedir e a venda anotada na hora.",
    recursos: [
      {
        icone: "📦",
        titulo: "Produtos com foto e estoque",
        texto: "Cadastre cada peça com foto, preço e quantidade, e veja quando está acabando.",
        modulo: "Produtos",
      },
      {
        icone: "🔗",
        titulo: "Story com link do produto",
        texto: "Poste o produto e a cliente pede pelo link. O pedido chega na tela Interesses.",
        modulo: "Interesses",
      },
      {
        icone: "💬",
        titulo: "Do pedido à venda",
        texto: "Responda a cliente pelo WhatsApp com a mensagem pronta e transforme o pedido em venda.",
        modulo: "Interesses",
      },
      {
        icone: "🛒",
        titulo: "Vendas e fiado",
        texto: "Pix, dinheiro, cartão ou fiado. O que falta pagar fica anotado no nome da cliente.",
        modulo: "Vendas",
      },
      {
        icone: "📣",
        titulo: "Arte de promoção",
        texto: "Preço, foto e frase de destaque numa arte pronta para divulgar.",
        modulo: "Marketing",
      },
      {
        icone: "💸",
        titulo: "Cobranças",
        texto: "Veja quem deve e quanto, e mande a cobrança pronta no WhatsApp.",
        modulo: "Cobrancas",
      },
      RELATORIOS,
    ],
  },
  {
    perfil: "ServicosGerais",
    parametro: "servicos",
    nome: "Serviços e autônomos",
    icone: "🛠️",
    publico: "Prestadores de serviço e profissionais autônomos",
    resumo: "A agenda pelo seu link, os serviços com preço e as cobranças organizadas.",
    recursos: [
      {
        icone: "📅",
        titulo: "Agenda online pelo seu link",
        texto: "O cliente escolhe o serviço, o dia e o horário pelo celular. O horário já aparece na sua agenda.",
        modulo: "Agenda",
      },
      {
        icone: "⏰",
        titulo: "Lembrete de amanhã",
        texto: "Mostra quem tem horário amanhã e abre o WhatsApp com a mensagem pronta.",
        modulo: "Agenda",
      },
      {
        icone: "🧰",
        titulo: "Serviços com preço e duração",
        texto: "Cadastre o que você faz, quanto custa e quanto tempo leva.",
        modulo: "Servicos",
      },
      {
        icone: "📣",
        titulo: "Divulgar serviço e horário vago",
        texto: "Monte a arte de um serviço ou de um horário que vagou e mande para os clientes.",
        modulo: "Marketing",
      },
      {
        icone: "🛒",
        titulo: "Vendas",
        texto: "Anote o que você vendeu e como recebeu, até o fiado.",
        modulo: "Vendas",
      },
      {
        icone: "💸",
        titulo: "Cobranças",
        texto: "Veja quem deve e quanto, e mande a cobrança pronta no WhatsApp.",
        modulo: "Cobrancas",
      },
      RELATORIOS,
    ],
  },
];

// Três passos de "como começar", iguais para todo tipo de negócio.
export const PASSOS_PARA_COMECAR = [
  { titulo: "Crie sua conta", texto: "Nome do negócio, tipo, e-mail e senha. Uma tela só." },
  { titulo: "Cadastre o que você oferece", texto: "Serviços ou produtos, com preço e foto." },
  { titulo: "Mande o seu link", texto: "Coloque na bio, no status e no grupo de clientes." },
];

// Perguntas que quem está conhecendo costuma fazer. Só respostas que o sistema garante hoje.
export const PERGUNTAS_FREQUENTES = [
  {
    pergunta: "Preciso instalar alguma coisa?",
    resposta: "Não. Abre no navegador do celular ou do computador. Se quiser, dá para adicionar à tela de início do celular.",
  },
  {
    pergunta: "As mensagens saem sozinhas no meu WhatsApp?",
    resposta: "Não. O sistema abre o seu WhatsApp com a mensagem pronta e você só confere e envia. Nada sai sem você ver.",
  },
  {
    pergunta: "Meu cliente precisa baixar aplicativo?",
    resposta: "Não. Ele abre o seu link pelo celular para marcar um horário ou pedir um produto.",
  },
  {
    pergunta: "Vejo telas que não são do meu ramo?",
    resposta: "Não. Você escolhe o tipo do seu negócio no cadastro e o menu mostra só o que serve para você.",
  },
];

// Aceita a palavra do endereço (salao, beleza, alimentacao, varejo, loja, servicos) e devolve o perfil, ou null.
export function perfilDoParametro(valor: string | null | undefined): PerfilDaLanding | null {
  if (!valor) return null;
  const limpo = valor
    .trim()
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "");
  const apelidos: Record<string, PerfilDaLanding> = {
    salao: "Salao",
    beleza: "Salao",
    alimentacao: "Alimentacao",
    comida: "Alimentacao",
    varejo: "Loja",
    loja: "Loja",
    servicos: "ServicosGerais",
    servicosgerais: "ServicosGerais",
  };
  return apelidos[limpo] ?? null;
}

export function linkDeCadastro(perfil?: PerfilDaLanding): string {
  const nicho = perfil ? NICHOS_DA_LANDING.find((n) => n.perfil === perfil) : undefined;
  return nicho ? `/cadastro?tipo=${nicho.parametro}` : "/cadastro";
}
