// Link de pagamento por Pix mandado no WhatsApp do cliente: a dona escolhe Pix, toca no botão e a conversa abre
// com a mensagem pronta e o link. O cliente abre o link e vê o QR Code e o Pix copia e cola já com o valor certo.
// O código do link vem do servidor (assinado: ninguém troca o valor). Aqui ficam só o endereço e o texto.

export const linkDaPaginaDePagar = (origem: string, codigo: string) => `${origem.replace(/\/$/, "")}/pagar/${encodeURIComponent(codigo)}`;

// "R$ 15,00" sem depender do idioma do aparelho (a mensagem vai igual para todo mundo).
export function reais(valor: number): string {
  const [inteiro, centavos] = (Math.round(valor * 100) / 100).toFixed(2).split(".");
  return `R$ ${inteiro.replace(/\B(?=(\d{3})+(?!\d))/g, ".")},${centavos}`;
}

// Só o primeiro nome, para a mensagem soar como conversa ("Oi, José!"). Sem nome: "Oi!".
export function primeiroNome(nome: string | null | undefined): string | null {
  const primeiro = (nome ?? "").trim().split(/\s+/)[0];
  return primeiro ? primeiro : null;
}

// O que está sendo pago, para a frase da mensagem.
export type AssuntoDoPix = "compra" | "atendimento" | "conta" | "pendente";

const FRASES: Record<AssuntoDoPix, string> = {
  compra: "Sua compra",
  atendimento: "Seu atendimento",
  conta: "Sua conta",
  pendente: "O valor em aberto",
};

export function mensagemDoPixPeloWhatsApp(opcoes: { nome?: string | null; loja: string; valor: number; link: string; assunto?: AssuntoDoPix }): string {
  const nome = primeiroNome(opcoes.nome);
  const ola = nome ? `Oi, ${nome}!` : "Oi!";
  const oQue = FRASES[opcoes.assunto ?? "compra"];
  const ficou = opcoes.assunto === "pendente" ? "é de" : "ficou em";
  const loja = opcoes.loja.trim();
  return `${ola}${loja ? ` ${loja} aqui.` : ""} ${oQue} ${ficou} ${reais(opcoes.valor)}.\n\nPara pagar por Pix, é só abrir o link. Lá tem o QR Code e o Pix copia e cola com o valor certinho:\n${opcoes.link}`;
}
