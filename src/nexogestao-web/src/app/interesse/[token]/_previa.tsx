import { ImageResponse } from "next/og";
import type { Metadata } from "next";
import { API_URL } from "../../../lib/api";

// Prévia do link do produto no WhatsApp, Instagram e afins: quando a loja manda /interesse/<token>, o aplicativo mostra
// um cartão com a foto do produto, o nome e o preço, em vez do cartão genérico do NexoGestão.

export interface DadosDoProduto {
  nome: string;
  preco: number;
  faixas: { quantidade: number; preco: number }[];
  frase: string | null;
  foto: string | null;
  disponivel: boolean;
}

export const TAMANHO_PREVIA_PRODUTO = { width: 1000, height: 524 };

const brl = (v: number) => v.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

// Busca no servidor (guardada por 5 minutos). Se a API estiver acordando ou fora do ar, devolve null e a prévia sai genérica.
export async function buscarProdutoDaPrevia(token: string): Promise<DadosDoProduto | null> {
  try {
    const res = await fetch(`${API_URL}/api/publico/interesses/${encodeURIComponent(token)}`, {
      next: { revalidate: 300 },
      signal: AbortSignal.timeout(7000),
    });
    if (!res.ok) return null;
    const d = await res.json();
    const foto = typeof d.fotoUrl === "string" && /^(data:image\/(jpeg|png|webp);base64,|https:\/\/)/.test(d.fotoUrl) ? d.fotoUrl : null;
    return {
      nome: String(d.produtoNome ?? "Produto"),
      preco: Number(d.preco ?? 0),
      faixas: Array.isArray(d.faixasPreco) ? d.faixasPreco : [],
      frase: d.frase ? String(d.frase) : null,
      foto,
      disponivel: !!d.disponivel,
    };
  } catch {
    return null;
  }
}

// "1 por R$ 15,00 · 2 por R$ 25,00" quando tem preço por quantidade; senão só o preço.
export function textoDoPreco(d: DadosDoProduto): string {
  const faixas = d.faixas.filter((f) => f.quantidade > 1);
  if (faixas.length === 0) return brl(d.preco);
  return [`1 por ${brl(d.preco)}`, ...faixas.map((f) => `${f.quantidade} por ${brl(f.preco)}`)].join(" · ");
}

export function metadadosDoProduto(d: DadosDoProduto | null): Metadata {
  const titulo = d ? `${d.nome} · ${textoDoPreco(d)}` : "Veja este produto";
  const descricao = d ? (d.disponivel ? d.frase || "Toque para ver e garantir o seu." : "Essa peça não está mais disponível.") : "Toque para ver o produto e garantir o seu.";
  return { title: titulo, description: descricao, openGraph: { title: titulo, description: descricao, type: "website", locale: "pt_BR" } };
}

export function imagemDoProduto(d: DadosDoProduto | null) {
  const { width, height } = TAMANHO_PREVIA_PRODUTO;
  const precos = d ? textoDoPreco(d).split(" · ") : [];
  return new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", background: "linear-gradient(135deg, #1e2a4a 0%, #0b1020 100%)", color: "#ffffff" }}>
        <div style={{ width: height, height, display: "flex", alignItems: "center", justifyContent: "center", background: "#2a3555" }}>
          {d?.foto ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={d.foto} alt="" width={height} height={height} style={{ width: height, height, objectFit: "cover" }} />
          ) : (
            <div style={{ fontSize: 40, color: "#cfd6ea" }}>Foto do produto</div>
          )}
        </div>
        <div style={{ flex: 1, display: "flex", flexDirection: "column", justifyContent: "center", padding: "36px 40px" }}>
          <div style={{ display: "flex" }}>
            <div style={{ fontSize: 20, letterSpacing: 4, textTransform: "uppercase", fontWeight: 700, color: "#FFD54A", border: "2px solid #FFD54A", borderRadius: 999, padding: "6px 16px" }}>
              {d && !d.disponivel ? "Esgotado" : "Disponível agora"}
            </div>
          </div>
          <div style={{ fontSize: (d?.nome.length ?? 0) > 22 ? 46 : 60, fontWeight: 800, lineHeight: 1.1, marginTop: 22 }}>{d?.nome ?? "Veja este produto"}</div>
          {d?.frase && <div style={{ fontSize: 24, lineHeight: 1.3, color: "#cfd6ea", marginTop: 12 }}>{d.frase}</div>}
          <div style={{ display: "flex", flexWrap: "wrap", gap: 12, marginTop: 26 }}>
            {precos.map((t) => (
              <div key={t} style={{ fontSize: precos.length > 1 ? 30 : 44, fontWeight: 800, background: "#FFD54A", color: "#1a1a1a", borderRadius: 999, padding: precos.length > 1 ? "10px 22px" : "12px 30px" }}>
                {t}
              </div>
            ))}
          </div>
          <div style={{ fontSize: 22, color: "#cfd6ea", marginTop: 26 }}>Toque para garantir o seu</div>
        </div>
      </div>
    ),
    { width, height }
  );
}
