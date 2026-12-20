// Quando a dona responde "Preciso ver pessoalmente", a cliente precisa saber o que fazer em seguida:
// combinar a visita, como vir e o que acontece lá. Estes textos aparecem no link da cliente e no WhatsApp.
export const RESPOSTA_PADRAO_VER_PESSOALMENTE = "Preciso ver pessoalmente antes de passar o valor.";

// A cliente marca a visita sozinha pelo link (a visita leva uns 30 minutos e entra na agenda da dona).
export const MINUTOS_VISITA = 30;

export function passosDaVisita(): string[] {
  return [
    `Escolha abaixo o dia e o horário da visita. Leva uns ${MINUTOS_VISITA} minutos.`,
    "Venha com o cabelo solto, seco e sem creme, para dar para ver como ele está.",
    "Lá a gente olha o cabelo, passa o valor e já marca o seu horário.",
  ];
}

export function textoParaCombinarVisita(servico: string): string {
  return `Oi! Vocês pediram para ver meu cabelo pessoalmente (${servico}). Qual dia e horário posso passar aí?`;
}

// O link fica no meio e a mensagem termina com uma frase: no iPhone, a caixa de texto do WhatsApp mostra o fim
// da mensagem, e terminar no link dava a impressão de que só o link tinha ido.
export function mensagemVerPessoalmente(nome: string, servico: string, resposta: string | null, link: string): string {
  return `Oi, ${nome}! Vi suas fotos para ${servico}. ${resposta?.trim() || RESPOSTA_PADRAO_VER_PESSOALMENTE}\n\nEscolha o melhor dia e horário para a visita por aqui:\n${link}\n\nLeva uns ${MINUTOS_VISITA} minutos. Venha com o cabelo solto, seco e sem creme. Te espero!`;
}

export function mensagemComValor(nome: string, servico: string, valor: string, resposta: string | null, link: string): string {
  const extra = resposta?.trim() ? ` ${resposta.trim()}` : "";
  return `Oi, ${nome}! Vi suas fotos para ${servico}. O valor fica ${valor}.${extra}\n\nEscolha o melhor horário por aqui:\n${link}\n\nQualquer dúvida, é só responder aqui.`;
}
