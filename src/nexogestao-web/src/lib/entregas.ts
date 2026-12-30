// Etapas do pedido pelo site e entregas com motoboy. Sem nada de tela aqui, para os testes rodarem sozinhos.
import type { Modo } from "./pedidoOnline";

export type Etapa = "Recebido" | "Preparando" | "AguardandoMotoboy" | "Pronto" | "Entregue";
export const ORDEM_DAS_ETAPAS: Etapa[] = ["Recebido", "Preparando", "AguardandoMotoboy", "Pronto", "Entregue"];

// Etapas que aparecem nos botões: "esperando motoboy" só faz sentido na entrega.
export function etapasDoModo(modo: Modo | null | undefined): Etapa[] {
  return modo === "Entrega" ? ORDEM_DAS_ETAPAS : ORDEM_DAS_ETAPAS.filter((e) => e !== "AguardandoMotoboy");
}

// O nome de cada etapa muda com o jeito de receber: na entrega, "Pronto" é "Saiu para entrega".
// Depósito não cozinha: "Preparando" vira "Separando" para o cliente.
export function nomeDaEtapa(etapa: Etapa, modo: Modo | null | undefined, deposito = false): string {
  switch (etapa) {
    case "Recebido":
      return "Recebido";
    case "Preparando":
      return deposito ? "Separando" : "Preparando";
    case "AguardandoMotoboy":
      return "Pronto, esperando motoboy";
    case "Pronto":
      return modo === "Entrega" ? "Saiu para entrega" : modo === "Retirar" ? "Pronto para retirar" : "Pronto";
    case "Entregue":
      return modo === "Retirar" ? "Retirado" : "Entregue";
  }
}

// Frase que o cliente lê embaixo das etapas, na página do pedido.
export function fraseParaOCliente(etapa: Etapa, modo: Modo | null | undefined, motoboy?: string | null, deposito = false): string {
  switch (etapa) {
    case "Recebido":
      return "A loja recebeu o seu pedido.";
    case "Preparando":
      return deposito ? "Seu pedido está sendo separado." : "Seu pedido está sendo preparado.";
    case "AguardandoMotoboy":
      return "Seu pedido está pronto e esperando o motoboy.";
    case "Pronto":
      if (modo === "Entrega") return motoboy ? `${motoboy} saiu com o seu pedido e está a caminho.` : "Seu pedido saiu e está a caminho.";
      if (modo === "Retirar") return "Seu pedido está pronto. Pode vir buscar.";
      return "Seu pedido está pronto e já vai para a sua mesa.";
    case "Entregue":
      return modo === "Retirar" ? "Pedido retirado. Obrigado!" : "Pedido entregue. Obrigado!";
  }
}

// Aviso que a loja manda no WhatsApp do cliente a cada etapa (a loja toca, o WhatsApp abre com o texto pronto).
export function mensagemDaEtapaParaOCliente(p: { numero: number; nomeCliente?: string | null; loja?: string | null; etapa: Etapa; modo: Modo | null | undefined; motoboy?: string | null; deposito?: boolean }): string {
  const primeiro = (p.nomeCliente ?? "").trim().split(/\s+/)[0] || "";
  let frase: string;
  switch (p.etapa) {
    case "Recebido":
      frase = p.deposito ? `Recebemos o seu pedido. Já já começamos a separar.` : `Recebemos o seu pedido. Já já começamos a preparar.`;
      break;
    case "Preparando":
      frase = p.deposito ? `Seu pedido foi aceito! Já estamos separando tudo.` : `Seu pedido foi aceito! Já estamos preparando tudo com carinho.`;
      break;
    case "AguardandoMotoboy":
      frase = `Seu pedido está pronto e logo sai para a entrega.`;
      break;
    case "Pronto":
      frase = p.modo === "Entrega"
        ? `Boa notícia! Seu pedido já está a caminho${p.motoboy?.trim() ? ` com ${p.motoboy.trim().split(/\s+/)[0]}` : ""}.`
        : p.modo === "Retirar"
          ? `Seu pedido está pronto. Pode vir buscar!`
          : `Seu pedido está pronto e já vai para a sua mesa.`;
      break;
    case "Entregue":
      frase = `Seu pedido foi ${p.modo === "Retirar" ? "retirado" : "entregue"}. ${p.deposito ? "Obrigado pela preferência!" : "Obrigado e bom apetite!"}`;
      break;
  }
  return `*Pedido nº ${p.numero}*${p.loja?.trim() ? ` · ${p.loja.trim()}` : ""}\n${primeiro ? `Olá, ${primeiro}! ` : "Olá! "}${frase}`;
}

// A etapa seguinte, para o botão de um toque em Comandas (nula quando já foi entregue).
export function proximaEtapa(etapa: Etapa | null | undefined, modo?: Modo | null): Etapa | null {
  const ordem = etapasDoModo(modo);
  const i = ordem.indexOf(etapa ?? "Recebido");
  return i >= 0 && i < ordem.length - 1 ? ordem[i + 1] : null;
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

// Minutos desde um horário (nulo quando não tem horário).
export function minutosDesde(desdeIso: string | null | undefined, agora: Date = new Date()): number | null {
  if (!desdeIso) return null;
  const t = new Date(desdeIso).getTime();
  return Number.isNaN(t) ? null : Math.max(0, Math.floor((agora.getTime() - t) / 60000));
}

// A caminho há mais de 35 min: a loja precisa ligar para o motoboy/cliente.
export const LIMITE_ATRASO_MIN = 35;
export function entregaAtrasada(saiuIso: string | null | undefined, agora: Date = new Date()): boolean {
  const m = minutosDesde(saiuIso, agora);
  return m !== null && m > LIMITE_ATRASO_MIN;
}

// "14:32" no horário da loja, para o cartão de entrega.
export function horaCurta(iso: string | null | undefined): string {
  if (!iso) return "";
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? "" : d.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" });
}

// Selo de pagamento do cartão: a loja bate o olho e sabe se cobra ou não.
export function seloDePagamento(p: {
  fechada?: boolean;
  pagarPorPix?: boolean;
  clienteAvisouPix?: boolean;
  total: number;
  trocoPara?: number | null;
}): { texto: string; tipo: "pago" | "cobrar" | "pix" } {
  const valor = `R$ ${p.total.toFixed(2).replace(".", ",")}`;
  if (p.fechada) return { texto: "PAGO", tipo: "pago" };
  if (p.pagarPorPix && p.clienteAvisouPix) return { texto: `Pix: cliente diz que pagou ${valor} — confira`, tipo: "pix" };
  if (p.pagarPorPix) return { texto: `COBRAR ${valor} no Pix`, tipo: "pix" };
  const troco = p.trocoPara && p.trocoPara > p.total ? ` (troco p/ R$ ${p.trocoPara.toFixed(2).replace(".", ",")})` : "";
  return { texto: `COBRAR ${valor}${troco}`, tipo: "cobrar" };
}

// ---------- motoboy no mapa ----------

// Mapa grátis do OpenStreetMap, com um alfinete onde o motoboy está (cerca de 1 km em volta).
export function mapaDoMotoboy(latitude: number, longitude: number): string {
  const d = 0.006;
  const caixa = [longitude - d, latitude - d, longitude + d, latitude + d].map((n) => n.toFixed(5)).join(",");
  return `https://www.openstreetmap.org/export/embed.html?bbox=${caixa}&layer=mapnik&marker=${latitude.toFixed(5)},${longitude.toFixed(5)}`;
}

// Abre o mesmo ponto no app de mapa do celular.
export function abrirPontoNoMapa(latitude: number, longitude: number): string {
  return `https://www.google.com/maps/search/?api=1&query=${latitude.toFixed(5)},${longitude.toFixed(5)}`;
}

// Minutos entre dois horários, ou null se falta algum.
export function minutosEntre(deIso: string | null | undefined, ateIso: string | null | undefined): number | null {
  if (!deIso || !ateIso) return null;
  const m = Math.round((new Date(ateIso).getTime() - new Date(deIso).getTime()) / 60000);
  return Number.isFinite(m) && m >= 0 ? m : null;
}

// "18 min" ou "1 h 05 min".
export function tempoEscrito(minutos: number | null | undefined): string {
  if (minutos == null) return "—";
  if (minutos < 60) return `${minutos} min`;
  const h = Math.floor(minutos / 60);
  const m = minutos % 60;
  return m ? `${h} h ${String(m).padStart(2, "0")} min` : `${h} h`;
}

// Dias no fuso de Brasília, no formato aaaa-mm-dd (o mesmo que a API usa no relatório de entregas).
export function diaEmBrasilia(d: Date = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo", year: "numeric", month: "2-digit", day: "2-digit" }).format(d);
}

export type PeriodoDoRelatorio = "hoje" | "ontem" | "7dias" | "mes";

export function periodoDoRelatorio(p: PeriodoDoRelatorio, agora: Date = new Date()): { de: string; ate: string } {
  const hoje = diaEmBrasilia(agora);
  const menosDias = (n: number) => diaEmBrasilia(new Date(agora.getTime() - n * 86_400_000));
  if (p === "ontem") return { de: menosDias(1), ate: menosDias(1) };
  if (p === "7dias") return { de: menosDias(6), ate: hoje };
  if (p === "mes") return { de: `${hoje.slice(0, 8)}01`, ate: hoje };
  return { de: hoje, ate: hoje };
}
