// Chamadas da página pública do pedido pelo site (separadas da lib para os testes rodarem sem a API).
import { API_URL, FalhaDeRede, apiFetch } from "../../lib/api";
import type { CardapioOnline, Modo, corpoDoPedido } from "../../lib/pedidoOnline";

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
