// Chamadas da página pública do pedido pelo site (separadas da lib para os testes rodarem sem a API).
import { API_URL, FalhaDeRede, apiFetch } from "../../lib/api";
import type { CardapioOnline, Modo, corpoDoPedido } from "../../lib/pedidoOnline";
import type { Etapa } from "../../lib/entregas";

// ---------- chamadas ----------

type Resultado<T> = { ok: true; dados: T } | { ok: false; mensagem: string; naoExiste?: boolean };

async function lerResposta<T>(res: Response, padrao: string): Promise<Resultado<T>> {
  if (res.ok) return { ok: true, dados: (await res.json()) as T };
  const d = await res.json().catch(() => null);
  return { ok: false, mensagem: d?.mensagem ?? padrao, naoExiste: res.status === 404 };
}

async function chamar<T>(url: string, init: RequestInit, padrao: string): Promise<Resultado<T>> {
  try {
    return await lerResposta<T>(await apiFetch(url, init), padrao);
  } catch (e) {
    return { ok: false, mensagem: e instanceof FalhaDeRede ? e.message : padrao };
  }
}

const base = `${API_URL}/api/publico/pedido-online`;

export const buscarCardapioOnline = (empresaId: number) =>
  chamar<CardapioOnline>(`${base}/${empresaId}`, {}, "Não foi possível abrir o cardápio. Tente de novo.");

export const enviarPedidoOnline = (empresaId: number, corpo: ReturnType<typeof corpoDoPedido>) =>
  chamar<{ numero: number; codigo: string; total: number; repetido: boolean }>(
    `${base}/${empresaId}/pedido`,
    { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(corpo) },
    "Não foi possível mandar o pedido. Tente de novo."
  );

export interface PedidoAcompanhado {
  loja: { nome: string; whatsApp: string | null };
  numero: number;
  status: "Recebido" | "Concluido";
  etapa?: Etapa; // versão antiga da API não manda
  motoboy?: string | null; // primeiro nome de quem leva, só na entrega
  modo: Modo | null;
  mesa: string | null;
  nomeCliente: string | null;
  pagarPorPix: boolean;
  clienteAvisouPix: boolean;
  itens: { nome: string; quantidade: number; preco: number; subtotal: number }[];
  total: number;
  pix: { copiaECola: string; recebedor: string } | null;
}

export const acompanharPedido = (codigo: string) =>
  chamar<PedidoAcompanhado>(`${base}/acompanhar/${encodeURIComponent(codigo)}`, { cache: "no-store" }, "Não foi possível abrir o pedido. Tente de novo.");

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
  observacao?: string | null;
  itens?: { nome: string; quantidade: number }[];
  total?: number;
  pagarPorPix?: boolean;
  clienteAvisouPix?: boolean;
  jaPago?: boolean;
}

const baseEntrega = `${API_URL}/api/publico/entrega`;

export const verEntrega = (codigo: string) =>
  chamar<EntregaDoMotoboy>(`${baseEntrega}/${encodeURIComponent(codigo)}`, { cache: "no-store" }, "Não foi possível abrir a entrega. Tente de novo.");

export const marcarEntregue = (codigo: string) =>
  chamar<{ entregue: boolean }>(`${baseEntrega}/${encodeURIComponent(codigo)}/entreguei`, { method: "POST" }, "Não foi possível avisar a loja. Tente de novo.");

// ---------- link de pagamento por Pix (mandado no WhatsApp pela loja) ----------

export interface PagamentoPorLink {
  loja: { nome: string; whatsApp: string | null };
  valor: number;
  vencido: boolean;
  pix?: { copiaECola: string; recebedor: string } | null;
}

export const abrirLinkDePagar = (codigo: string) =>
  chamar<PagamentoPorLink>(`${API_URL}/api/publico/pagar/${encodeURIComponent(codigo)}`, { cache: "no-store" }, "Não foi possível abrir o pagamento. Tente de novo.");
