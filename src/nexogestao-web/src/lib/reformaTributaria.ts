import { API_URL, apiFetch } from "./api";

// Reforma tributária (IBS/CBS) e NCM: as tabelas oficiais ficam no servidor (iguais para todas as lojas).
// Aqui só as buscas e os textos que as telas usam.

export interface NcmAchado {
  codigo: string;
  formatado: string;
  descricao: string;
  descricaoItem: string;
}

export interface NcmDetalhe {
  carregada: boolean;
  existe: boolean;
  formatado?: string;
  descricao?: string;
  descricaoItem?: string;
  vigente?: boolean;
  fim?: string | null;
}

export interface ClassTribItem {
  codigo: string;
  cst: string;
  cstNome?: string | null;
  nome: string;
  reducaoIbs?: number | null;
  reducaoCbs?: number | null;
}

function cabecalho(): RequestInit {
  const token = typeof localStorage === "undefined" ? "" : localStorage.getItem("nexo_token") ?? "";
  return { headers: { Authorization: `Bearer ${token}` } };
}

/** NCM formatado 0000.00.00 (aceita com ou sem pontos). */
export function formatarNcm(texto: string | null | undefined): string {
  const d = (texto ?? "").replace(/\D/g, "");
  return d.length === 8 ? `${d.slice(0, 4)}.${d.slice(4, 6)}.${d.slice(6)}` : d;
}

export async function buscarNcm(texto: string): Promise<{ carregada: boolean; itens: NcmAchado[] }> {
  const r = await apiFetch(`${API_URL}/api/fiscal/ncm?busca=${encodeURIComponent(texto)}`, cabecalho());
  if (!r.ok) return { carregada: false, itens: [] };
  return (await r.json()) as { carregada: boolean; itens: NcmAchado[] };
}

export async function lerNcm(codigo: string): Promise<NcmDetalhe | null> {
  const d = codigo.replace(/\D/g, "");
  if (d.length !== 8) return null;
  const r = await apiFetch(`${API_URL}/api/fiscal/ncm/${d}`, cabecalho());
  return r.ok ? ((await r.json()) as NcmDetalhe) : null;
}

export async function buscarClassTrib(texto: string): Promise<ClassTribItem[]> {
  const r = await apiFetch(`${API_URL}/api/fiscal/classtrib?busca=${encodeURIComponent(texto)}`, cabecalho());
  if (!r.ok) return [];
  const d = (await r.json()) as { itens: ClassTribItem[] };
  return d.itens;
}

/** Texto curto da redução do cClassTrib (o que muda na alíquota). */
export function textoDaReducao(c: Pick<ClassTribItem, "reducaoIbs" | "reducaoCbs">): string {
  if (c.reducaoIbs == null || c.reducaoCbs == null) return "alíquota: o contador confere";
  if (c.reducaoIbs === 100 && c.reducaoCbs === 100) return "alíquota zero";
  if (c.reducaoIbs === 0 && c.reducaoCbs === 0) return "alíquota cheia";
  return `${c.reducaoCbs}% de redução`;
}
