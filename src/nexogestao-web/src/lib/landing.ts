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
  titulo: "Quanto você ganhou",
  texto: "Veja quanto dinheiro entrou e se foi no Pix, no dinheiro ou no cartão.",
  modulo: "Financeiro",
};

export const NICHOS_DA_LANDING: NichoDaLanding[] = [
  {
    perfil: "Alimentacao",
    parametro: "alimentacao",
    nome: "Lanchonete, bar e restaurante",
    icone: "🍔",
    publico: "Lanchonete, bar, restaurante, marmitaria",
    resumo: "Anote os pedidos, receba no balcão, veja o que está acabando e divulgue o cardápio.",
    recursos: [
      {
        icone: "🧾",
        titulo: "Comandas",
        texto: "Anote o pedido de cada cliente e feche a conta quando ele terminar.",
        modulo: "Comandas",
      },
      {
        icone: "🛒",
        titulo: "Venda rápida no balcão",
        texto: "Receba no Pix, no dinheiro, no cartão ou fiado. Quem fica devendo fica anotado.",
        modulo: "Vendas",
      },
      {
        icone: "📦",
        titulo: "Produtos e estoque",
        texto: "Cadastre o que você vende com foto e preço. O sistema mostra o que está acabando.",
        modulo: "Produtos",
      },
      {
        icone: "🍟",
        titulo: "Imagem do cardápio",
        texto: "O sistema monta a imagem do cardápio com os seus produtos. É só postar ou mandar.",
        modulo: "Produtos",
      },
      {
        icone: "📣",
        titulo: "Imagem de promoção",
        texto: "Coloque foto, preço e uma frase. A imagem fica pronta para divulgar.",
        modulo: "Marketing",
      },
      {
        icone: "💸",
        titulo: "Fiado e cobranças",
        texto: "Veja quem deve e quanto. Mande a cobrança pelo WhatsApp com a mensagem pronta.",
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
    resumo: "Mostre seus produtos, receba pedidos pelo link e anote cada venda.",
    recursos: [
      {
        icone: "📦",
        titulo: "Produtos com foto e estoque",
        texto: "Cadastre cada peça com foto, preço e quantidade. Veja o que está acabando.",
        modulo: "Produtos",
      },
      {
        icone: "🔗",
        titulo: "Story com link do produto",
        texto: "Poste o produto no Instagram ou no status. A cliente toca no link e faz o pedido.",
        modulo: "Interesses",
      },
      {
        icone: "💬",
        titulo: "Do pedido à venda",
        texto: "Os pedidos chegam numa lista. Você responde no WhatsApp e transforma em venda.",
        modulo: "Interesses",
      },
      {
        icone: "🛒",
        titulo: "Vendas e fiado",
        texto: "Receba no Pix, no dinheiro, no cartão ou fiado. Quem fica devendo fica anotado.",
        modulo: "Vendas",
      },
      {
        icone: "📣",
        titulo: "Imagem de promoção",
        texto: "Coloque foto, preço e uma frase. A imagem fica pronta para divulgar.",
        modulo: "Marketing",
      },
      {
        icone: "💸",
        titulo: "Cobranças",
        texto: "Veja quem deve e quanto. Mande a cobrança pelo WhatsApp com a mensagem pronta.",
        modulo: "Cobrancas",
      },
      RELATORIOS,
    ],
  },
  {
    perfil: "Salao",
    parametro: "salao",
    nome: "Salão e beleza",
    icone: "💇‍♀️",
    publico: "Salão, barbearia, manicure, estética",
    resumo: "A cliente marca o horário sozinha pelo celular. Você lembra, cobra e divulga pelo WhatsApp.",
    recursos: [
      {
        icone: "📅",
        titulo: "Agenda online pelo seu link",
        texto: "Você manda um link. A cliente escolhe o serviço, o dia e a hora. O horário já cai na sua agenda.",
        modulo: "Agenda",
      },
      {
        icone: "📸",
        titulo: "Avaliação por foto antes do preço",
        texto: "Para mechas ou química, a cliente manda foto do cabelo. Você vê a foto e diz o preço. Depois ela marca o horário.",
        modulo: "Agenda",
      },
      {
        icone: "📋",
        titulo: "Tabela de serviços e preços",
        texto: "Seus serviços e preços numa lista bonita, pronta para mandar no WhatsApp.",
        modulo: "Servicos",
      },
      {
        icone: "⏰",
        titulo: "Lembrete de amanhã",
        texto: "O sistema mostra quem vem amanhã. Você toca e a mensagem de lembrete já abre pronta no WhatsApp.",
        modulo: "Agenda",
      },
      {
        icone: "🎂",
        titulo: "Aniversariantes do mês",
        texto: "Veja quem faz aniversário no mês e mande os parabéns com um presente.",
        modulo: "Clientes",
      },
      {
        icone: "📣",
        titulo: "Divulgar promoção e horário vago",
        texto: "Faça uma imagem bonita da promoção ou do horário que ficou livre e mande para as clientes.",
        modulo: "Marketing",
      },
      {
        icone: "💳",
        titulo: "Clientes e cobranças",
        texto: "Veja o que cada cliente já fez, quem ainda deve e mande a cobrança pelo WhatsApp.",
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
    resumo: "O cliente marca pelo celular. Você lembra, cobra e divulga sem complicação.",
    recursos: [
      {
        icone: "📅",
        titulo: "Agenda online pelo seu link",
        texto: "Você manda um link. O cliente escolhe o serviço, o dia e a hora. O horário já cai na sua agenda.",
        modulo: "Agenda",
      },
      {
        icone: "⏰",
        titulo: "Lembrete de amanhã",
        texto: "O sistema mostra quem vem amanhã. Você toca e a mensagem já abre pronta no WhatsApp.",
        modulo: "Agenda",
      },
      {
        icone: "🧰",
        titulo: "Seus serviços e preços",
        texto: "Anote o que você faz, quanto custa e quanto tempo leva.",
        modulo: "Servicos",
      },
      {
        icone: "📣",
        titulo: "Divulgar serviço e horário vago",
        texto: "Faça uma imagem do serviço ou do horário que ficou livre e mande para os clientes.",
        modulo: "Marketing",
      },
      {
        icone: "🛒",
        titulo: "Vendas",
        texto: "Anote o que vendeu e como recebeu. Até o fiado.",
        modulo: "Vendas",
      },
      {
        icone: "💸",
        titulo: "Cobranças",
        texto: "Veja quem deve e quanto. Mande a cobrança pelo WhatsApp com a mensagem pronta.",
        modulo: "Cobrancas",
      },
      RELATORIOS,
    ],
  },
];

// Três passos de "como começar", iguais para todo tipo de negócio.
export const PASSOS_PARA_COMECAR = [
  { titulo: "Crie sua conta", texto: "Coloque o nome do negócio, o tipo, seu e-mail e uma senha." },
  { titulo: "Cadastre o que você vende", texto: "Seus serviços ou produtos, com preço e foto." },
  { titulo: "Mande o seu link", texto: "Coloque no Instagram, no status e nos grupos do WhatsApp." },
];

// Perguntas que quem está conhecendo costuma fazer. Só respostas que o sistema garante hoje.
export const PERGUNTAS_FREQUENTES = [
  {
    pergunta: "Preciso instalar alguma coisa?",
    resposta: "Não. Funciona como um site, no celular ou no computador. Se quiser, dá para colocar um atalho na tela do celular.",
  },
  {
    pergunta: "As mensagens saem sozinhas do meu WhatsApp?",
    resposta: "Não. O sistema deixa a mensagem pronta. Você confere e aperta enviar.",
  },
  {
    pergunta: "Meu cliente precisa baixar aplicativo?",
    resposta: "Não. Ele abre o seu link pelo celular para marcar um horário ou pedir um produto.",
  },
  {
    pergunta: "Vou ver coisas que não são do meu negócio?",
    resposta: "Não. No cadastro você escolhe o tipo do seu negócio. Depois só aparece o que serve para você.",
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
