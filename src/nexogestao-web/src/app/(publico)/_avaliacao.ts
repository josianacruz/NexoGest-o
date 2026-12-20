import { API_URL, FalhaDeRede, apiFetch } from "../../lib/api";
import { mensagemDeErro } from "./_dados";

// Chamadas públicas (sem login) da avaliação por foto e da "geladeira" do salão.

export type StatusAvaliacao = "AguardandoAvaliacao" | "Orcada" | "Agendada" | "Recusada" | "Expirada";

export interface AvaliacaoPublica {
  status: StatusAvaliacao;
  empresaNome: string;
  empresaWhatsApp: string | null;
  servicoNome: string;
  valor: number | null;
  duracaoMinutos: number | null;
  resposta: string | null;
  validaAte: string | null;
  agendadoPara: string | null;
}

export interface ItemGeladeira {
  id: number;
  nome: string;
  preco: number;
  categoria: string | null;
  fotoUrl: string | null;
}

type Resultado<T> = { ok: true; dados: T } | { ok: false; status: number; mensagem: string };

async function enviar<T>(url: string, corpo: unknown, padrao: string): Promise<Resultado<T>> {
  try {
    const res = await apiFetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(corpo) }, { timeoutMs: 60_000 });
    if (!res.ok) return { ok: false, status: res.status, mensagem: await mensagemDeErro(res, padrao) };
    return { ok: true, dados: (await res.json()) as T };
  } catch (e) {
    // Sem rede: nada foi gravado, então a cliente pode tocar de novo (o que ela preencheu continua na tela).
    return { ok: false, status: 0, mensagem: e instanceof FalhaDeRede ? e.message : padrao };
  }
}

export function enviarAvaliacao(empresaId: number, corpo: { servicoId: number; nomeCliente: string; celular: string; comentario: string; fotos: string[] }) {
  return enviar<{ token: string }>(`${API_URL}/api/publico/empresas/${empresaId}/avaliacoes`, corpo, "Não foi possível enviar as fotos. Tente de novo.");
}

export async function obterAvaliacao(token: string): Promise<AvaliacaoPublica> {
  const res = await apiFetch(`${API_URL}/api/publico/avaliacoes/${encodeURIComponent(token)}`, { cache: "no-store" });
  if (!res.ok) throw new Error(await mensagemDeErro(res, "Não foi possível abrir este link."));
  return res.json();
}

export async function horariosDaAvaliacao(token: string, data: string): Promise<string[]> {
  const res = await apiFetch(`${API_URL}/api/publico/avaliacoes/${encodeURIComponent(token)}/horarios?data=${data}`);
  if (!res.ok) throw new Error(await mensagemDeErro(res, "Não foi possível buscar os horários."));
  return res.json();
}

export function agendarAvaliacao(token: string, data: string, hora: string) {
  return enviar<{ id: number; dataHora: string; servicoNome: string; valor: number }>(
    `${API_URL}/api/publico/avaliacoes/${encodeURIComponent(token)}/agendar`,
    { data, hora },
    "Não foi possível confirmar o horário. Tente de novo."
  );
}

export async function buscarGeladeira(empresaId: number): Promise<ItemGeladeira[]> {
  try {
    const res = await apiFetch(`${API_URL}/api/publico/empresas/${empresaId}/cardapio`);
    if (!res.ok) return [];
    const itens = await res.json();
    return Array.isArray(itens) ? itens : [];
  } catch {
    return []; // a geladeira é um extra: se falhar, a página de agendar segue normal
  }
}


export function enviarPedidoDoCardapio(empresaId: number, corpo: { nomeCliente: string; celular: string | null; itens: { produtoId: number; quantidade: number }[] }) {
  return enviar<{ total: number; resumo: string; naConta: boolean }>(
    `${API_URL}/api/publico/empresas/${empresaId}/cardapio/pedido`,
    corpo,
    "Não foi possível mandar o pedido. Tente de novo."
  );
}
