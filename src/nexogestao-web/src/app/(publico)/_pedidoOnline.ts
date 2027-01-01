// Chamadas da página pública do pedido pelo site (separadas da lib para os testes rodarem sem a API).
import { API_URL, FalhaDeRede, apiFetch } from "../../lib/api";
import type { CardapioOnline, Modo, TempoDeEntrega, corpoDoPedido } from "../../lib/pedidoOnline";
import type { Etapa } from "../../lib/entregas";

// ---------- chamadas ----------

type Resultado<T> = { ok: true; dados: T } | { ok: false; mensagem: string; naoExiste?: boolean; pedidoQueNaoMuda?: { numero: number; codigo: string } };

async function lerResposta<T>(res: Response, padrao: string): Promise<Resultado<T>> {
  if (res.ok) return { ok: true, dados: (await res.json()) as T };
  const d = await res.json().catch(() => null);
  // 409: a pessoa tentou mudar um pedido que a loja já começou.
  const pedidoQueNaoMuda = res.status === 409 && typeof d?.codigo === "string" && typeof d?.numero === "number" ? { numero: d.numero as number, codigo: d.codigo as string } : undefined;
  return { ok: false, mensagem: d?.mensagem ?? padrao, naoExiste: res.status === 404, pedidoQueNaoMuda };
}

async function chamar<T>(url: string, init: RequestInit, padrao: string): Promise<Resultado<T>> {
  try {
    return await lerResposta<T>(await apiFetch(url, init), padrao);
  } catch (e) {
    return { ok: false, mensagem: e instanceof FalhaDeRede ? e.message : padrao };
  }
}

const base = `${API_URL}/api/publico/pedido-online`;

// Link com o nome da loja (/deposito-mg): descobre o número da loja para abrir o cardápio dela.
export const lojaPeloLink = (link: string) =>
  chamar<{ empresaId: number }>(`${base}/loja/${encodeURIComponent(link)}`, { cache: "no-store" }, "Não foi possível abrir a loja. Tente de novo.");

export const buscarCardapioOnline = (empresaId: number) =>
  chamar<CardapioOnline>(`${base}/${empresaId}`, {}, "Não foi possível abrir o cardápio. Tente de novo.");

export const enviarPedidoOnline = (empresaId: number, corpo: ReturnType<typeof corpoDoPedido>) =>
  chamar<{ numero: number; codigo: string; total: number; repetido: boolean; mudado?: boolean; juntou?: boolean }>(
    `${base}/${empresaId}/pedido`,
    { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(corpo) },
    "Não foi possível mandar o pedido. Tente de novo."
  );

export interface PedidoAcompanhado {
  loja: { nome: string; whatsApp: string | null };
  empresaId?: number; // versão antiga da API não manda
  deposito?: boolean; // depósito: "separando" em vez de "preparando"
  podeMudar?: boolean; // a loja ainda não começou: o cliente pode voltar e mudar
  numero: number;
  status: "Recebido" | "Concluido";
  etapa?: Etapa; // versão antiga da API não manda
  motoboy?: string | null; // primeiro nome de quem leva, só na entrega
  modo: Modo | null;
  mesa: string | null;
  nomeCliente: string | null;
  pagarPorPix: boolean;
  clienteAvisouPix: boolean;
  itens: { produtoId?: number; nome: string; gelada?: boolean | null; quantidade: number; preco: number; subtotal: number }[];
  pedidoEm?: string; // hora do pedido (para a previsão da entrega)
  tempoEntrega?: TempoDeEntrega | null; // "30 a 45 min" da loja; só na entrega
  taxaEntrega?: number; // já somada no total
  descontoFidelidade?: number; // já tirado do total
  fidelidade?: { pedidos: number; desconto: number; noCartao: number; faltam: number } | null; // cartão fidelidade do cliente
  bairro?: string | null;
  total: number;
  pix: { copiaECola: string; recebedor: string } | null;
  // Mesa pelo QR Code (versão antiga da API não manda): a mesa tem uma conta só.
  contaDaMesa?: boolean;
  pedidosNaMesa?: number;
  aguardandoAceite?: boolean; // a equipe ainda vai confirmar o primeiro pedido da mesa
  garcomChamado?: boolean;
  contaPedida?: boolean; // tocou em "Pedir a conta": aparece o Pix do total da mesa, se a loja tem
}

export const acompanharPedido = (codigo: string) =>
  chamar<PedidoAcompanhado>(`${base}/acompanhar/${encodeURIComponent(codigo)}`, { cache: "no-store" }, "Não foi possível abrir o pedido. Tente de novo.");

export const chamarNaMesa = (codigo: string, tipo: "Garcom" | "Conta") =>
  chamar<{ chamado: string }>(
    `${base}/acompanhar/${encodeURIComponent(codigo)}/chamar`,
    { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ tipo }) },
    "Não foi possível chamar agora. Tente de novo ou chame o atendente."
  );

export const avisarQuePagou = (codigo: string) =>
  chamar<{ avisado: boolean }>(`${base}/acompanhar/${encodeURIComponent(codigo)}/paguei`, { method: "POST" }, "Não foi possível avisar a loja. Tente de novo.");

// ---------- motoboy ----------

export interface EntregaDoMotoboy {
  loja: { nome: string; whatsApp: string | null };
  numero: number;
  entregue: boolean;
  encerrado: boolean; // entregue ou link vencido: não mostra mais nada do cliente
  entregador?: string | null;
  nomeCliente?: string | null;
  celular?: string | null;
  endereco?: string | null;
  bairro?: string | null;
  observacao?: string | null;
  itens?: { nome: string; quantidade: number }[];
  taxaEntrega?: number;
  total?: number;
  pagarPorPix?: boolean;
  clienteAvisouPix?: boolean;
  jaPago?: boolean;
  mostrandoLocal?: boolean;
}

const baseEntrega = `${API_URL}/api/publico/entrega`;

export const verEntrega = (codigo: string) =>
  chamar<EntregaDoMotoboy>(`${baseEntrega}/${encodeURIComponent(codigo)}`, { cache: "no-store" }, "Não foi possível abrir a entrega. Tente de novo.");

export const marcarEntregue = (codigo: string) =>
  chamar<{ entregue: boolean }>(`${baseEntrega}/${encodeURIComponent(codigo)}/entreguei`, { method: "POST" }, "Não foi possível avisar a loja. Tente de novo.");

export const mandarLocal = (codigo: string, latitude: number, longitude: number) =>
  chamar<{ mostrandoLocal: boolean }>(
    `${baseEntrega}/${encodeURIComponent(codigo)}/local`,
    { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ latitude, longitude }) },
    "Não foi possível mandar sua localização. Tentando de novo.",
  );

export const pararLocal = (codigo: string) =>
  chamar<{ mostrandoLocal: boolean }>(`${baseEntrega}/${encodeURIComponent(codigo)}/parar-local`, { method: "POST" }, "Não foi possível parar. Tente de novo.");

// ---------- link de pagamento por Pix (mandado no WhatsApp pela loja) ----------

export interface PagamentoPorLink {
  loja: { nome: string; whatsApp: string | null };
  valor: number;
  vencido: boolean;
  pix?: { copiaECola: string; recebedor: string } | null;
}

export const abrirLinkDePagar = (codigo: string) =>
  chamar<PagamentoPorLink>(`${API_URL}/api/publico/pagar/${encodeURIComponent(codigo)}`, { cache: "no-store" }, "Não foi possível abrir o pagamento. Tente de novo.");
