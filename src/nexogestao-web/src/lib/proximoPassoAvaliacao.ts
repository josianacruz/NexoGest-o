// Quando a dona responde "Preciso ver pessoalmente", a cliente precisa saber o que fazer em seguida:
// combinar a visita, como vir e o que acontece lá. Estes textos aparecem no link da cliente e no WhatsApp.
export const RESPOSTA_PADRAO_VER_PESSOALMENTE = "Preciso ver pessoalmente antes de passar o valor.";

export function passosDaVisita(temWhatsApp: boolean): string[] {
  return [
    temWhatsApp ? "Toque no botão abaixo e combine o dia e o horário da visita pelo WhatsApp." : "Passe no salão ou ligue para combinar o dia e o horário da visita.",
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
  return `Oi, ${nome}! Vi suas fotos para ${servico}. ${resposta?.trim() || RESPOSTA_PADRAO_VER_PESSOALMENTE}\n\nMe responde aqui qual dia e horário fica bom para você passar no salão. Venha com o cabelo solto, seco e sem creme.\n\nOs detalhes estão neste link:\n${link}\n\nTe espero!`;
}

export function mensagemComValor(nome: string, servico: string, valor: string, resposta: string | null, link: string): string {
  const extra = resposta?.trim() ? ` ${resposta.trim()}` : "";
  return `Oi, ${nome}! Vi suas fotos para ${servico}. O valor fica ${valor}.${extra}\n\nEscolha o melhor horário por aqui:\n${link}\n\nQualquer dúvida, é só responder aqui.`;
}
