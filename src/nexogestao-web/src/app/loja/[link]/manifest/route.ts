import { API_URL } from "../../../../lib/api";
import { LINK_VALIDO, manifestoDaLoja, nomePeloLink } from "../../../../lib/appDaLoja";

// Manifesto do "app" da loja (site/deposito-mg instalado na tela do celular): nome, cor e ícone da loja.
// Se a API estiver dormindo, não espera demais: usa o nome do link, e o celular instala do mesmo jeito.
export async function GET(_req: Request, { params }: { params: Promise<{ link: string }> }) {
  const { link: bruto } = await params;
  const link = String(bruto ?? "").toLowerCase();
  if (!LINK_VALIDO.test(link) || link.length > 40) return new Response("Não encontrado", { status: 404 });

  let nome = nomePeloLink(link);
  let cor: string | null = null;
  try {
    const sinal = AbortSignal.timeout(6000);
    const loja = await fetch(`${API_URL}/api/publico/pedido-online/loja/${encodeURIComponent(link)}`, { signal: sinal, cache: "no-store" });
    if (loja.ok) {
      const { empresaId } = (await loja.json()) as { empresaId: number };
      const card = await fetch(`${API_URL}/api/publico/pedido-online/${Number(empresaId)}`, { signal: sinal, cache: "no-store" });
      if (card.ok) {
        const d = (await card.json()) as { loja?: { nome?: string }; corCardapio?: string | null };
        // O nome da loja pode vir com o slogan ("Depósito MG | Gelada 24h"): o app leva só o nome.
        const lido = String(d.loja?.nome ?? "").split("|")[0].trim();
        if (lido) nome = lido;
        cor = d.corCardapio ?? null;
      }
    }
  } catch {
    /* API dormindo ou fora: segue com o nome do link */
  }

  return new Response(JSON.stringify(manifestoDaLoja(link, nome, cor)), {
    headers: { "Content-Type": "application/manifest+json; charset=utf-8", "Cache-Control": "public, max-age=3600" },
  });
}
