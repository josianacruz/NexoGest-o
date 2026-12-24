// Etapas do pedido pelo site e entregas com motoboy. Sem nada de tela aqui, para os testes rodarem sozinhos.
import type { Modo } from "./pedidoOnline";

export type Etapa = "Recebido" | "Preparando" | "Pronto" | "Entregue";
export const ORDEM_DAS_ETAPAS: Etapa[] = ["Recebido", "Preparando", "Pronto", "Entregue"];

// O nome de cada etapa muda com o jeito de receber: na entrega, "Pronto" é "Saiu para entrega".
export function nomeDaEtapa(etapa: Etapa, modo: Modo | null | undefined): string {
  switch (etapa) {
    case "Recebido":
      return "Recebido";
    case "Preparando":
      return "Preparando";
    case "Pronto":
      return modo === "Entrega" ? "Saiu para entrega" : modo === "Retirar" ? "Pronto para retirar" : "Pronto";
    case "Entregue":
      return modo === "Retirar" ? "Retirado" : "Entregue";
  }
}

// Frase que o cliente lê embaixo das etapas, na página do pedido.
export function fraseParaOCliente(etapa: Etapa, modo: Modo | null | undefined, motoboy?: string | null): string {
  switch (etapa) {
    case "Recebido":
      return "A loja recebeu o seu pedido.";
    case "Preparando":
      return "Seu pedido está sendo preparado.";
    case "Pronto":
      if (modo === "Entrega") return motoboy ? `${motoboy} saiu com o seu pedido e está a caminho.` : "Seu pedido saiu e está a caminho.";
      if (modo === "Retirar") return "Seu pedido está pronto. Pode vir buscar.";
      return "Seu pedido está pronto e já vai para a sua mesa.";
    case "Entregue":
      return modo === "Retirar" ? "Pedido retirado. Obrigado!" : "Pedido entregue. Obrigado!";
  }
}

// A etapa seguinte, para o botão de um toque em Comandas (nula quando já foi entregue).
export function proximaEtapa(etapa: Etapa | null | undefined): Etapa | null {
  const i = ORDEM_DAS_ETAPAS.indexOf(etapa ?? "Recebido");
  return i >= 0 && i < ORDEM_DAS_ETAPAS.length - 1 ? ORDEM_DAS_ETAPAS[i + 1] : null;
}

export const etapaJaPassou = (etapa: Etapa, atual: Etapa) => ORDEM_DAS_ETAPAS.indexOf(etapa) <= ORDEM_DAS_ETAPAS.indexOf(atual);

export const linkDoMotoboy = (origem: string, codigo: string) => `${origem}/entrega/${codigo}`;

export function mensagemParaOMotoboy(nome: string, numero: number, link: string): string {
  const primeiro = nome.trim().split(/\s+/)[0] || "";
  return `${primeiro ? `Oi, ${primeiro}! ` : ""}Entrega do pedido nº ${numero}. Endereço e valor neste link. Quando entregar, toque em Entreguei: ${link}`;
}

// "agora", "há 5 min", "há 1 h 10 min".
export function haQuantoTempo(desdeIso: string | null | undefined, agora: Date = new Date()): string {
  if (!desdeIso) return "";
  const minutos = Math.max(0, Math.floor((agora.getTime() - new Date(desdeIso).getTime()) / 60000));
  if (minutos < 1) return "agora";
  if (minutos < 60) return `há ${minutos} min`;
  const h = Math.floor(minutos / 60);
  const m = minutos % 60;
  return m ? `há ${h} h ${m} min` : `há ${h} h`;
}

// Quanto tempo levou da saída até a entrega: "levou 25 min".
export function quantoLevou(saiuIso: string | null | undefined, entregueIso: string | null | undefined): string {
  if (!saiuIso || !entregueIso) return "";
  const minutos = Math.max(0, Math.round((new Date(entregueIso).getTime() - new Date(saiuIso).getTime()) / 60000));
  if (minutos < 60) return `levou ${minutos} min`;
  const h = Math.floor(minutos / 60);
  const m = minutos % 60;
  return m ? `levou ${h} h ${m} min` : `levou ${h} h`;
}

// O que o motoboy precisa saber do pagamento.
export function pagamentoParaOMotoboy(p: { pagarPorPix: boolean; clienteAvisouPix: boolean; jaPago: boolean; total: number }): string {
  const valor = `R$ ${p.total.toFixed(2).replace(".", ",")}`;
  if (p.jaPago) return `Já pago na loja. Não precisa cobrar.`;
  if (p.pagarPorPix && p.clienteAvisouPix) return `O cliente diz que pagou ${valor} por Pix. A loja confere. Não precisa cobrar.`;
  if (p.pagarPorPix) return `O cliente escolheu Pix (${valor}) e ainda não avisou que pagou. Se ele não pagou, combine com a loja.`;
  return `Cobrar ${valor} na entrega.`;
}

// Entregador cadastrado pela loja (nome e WhatsApp, só dígitos com 55).
export interface Entregador {
  id: number;
  nome: string;
  telefone: string;
}

// "5516993090151" -> "(16) 99309-0151", para a loja conferir o número.
export function mostrarTelefone(t: string | null | undefined): string {
  if (!t) return "";
  const d = t.replace(/\D/g, "").replace(/^55(?=\d{10,11}$)/, "");
  if (d.length === 11) return `(${d.slice(0, 2)}) ${d.slice(2, 7)}-${d.slice(7)}`;
  if (d.length === 10) return `(${d.slice(0, 2)}) ${d.slice(2, 6)}-${d.slice(6)}`;
  return t;
}
