import { API_URL, FalhaDeRede, apiFetch } from "../../lib/api";
import { mensagemDeErro } from "./_dados";

// Chamadas públicas (sem login) do link da vaga oferecida para quem está na lista de espera.

export interface VagaDaEspera {
  empresaNome: string;
  empresaWhatsApp: string | null;
  primeiroNome: string;
  servicoNome: string;
  dataHora: string;
  duracaoMinutos: number;
  status: "Aguardando" | "Aceita" | "Recusada" | "SemResposta" | "Cancelada";
  expiraEm: string | null;
  mensagem: string | null;
}

type Resultado<T> = { ok: true; dados: T } | { ok: false; status: number; mensagem: string };

const base = (token: string) => `${API_URL}/api/publico/espera/${encodeURIComponent(token)}`;

async function enviar<T>(url: string, padrao: string): Promise<Resultado<T>> {
  try {
    const res = await apiFetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: "{}" }, { timeoutMs: 60_000 });
    if (!res.ok) return { ok: false, status: res.status, mensagem: await mensagemDeErro(res, padrao) };
    return { ok: true, dados: (await res.json()) as T };
  } catch (e) {
    // Sem rede: nada foi gravado, então a cliente pode tocar de novo.
    return { ok: false, status: 0, mensagem: e instanceof FalhaDeRede ? e.message : padrao };
  }
}

export async function obterVaga(token: string): Promise<VagaDaEspera> {
  const res = await apiFetch(base(token), { cache: "no-store" });
  if (!res.ok) throw new Error(await mensagemDeErro(res, "Não foi possível abrir este link."));
  return res.json();
}

export const aceitarVaga = (token: string) => enviar<{ status: string }>(`${base(token)}/aceitar`, "Não foi possível aceitar. Tente de novo.");

export const recusarVaga = (token: string) => enviar<{ status: string }>(`${base(token)}/recusar`, "Não foi possível responder. Tente de novo.");
