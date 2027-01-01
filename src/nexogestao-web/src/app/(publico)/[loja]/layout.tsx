import type { Metadata } from "next";
import { LINK_VALIDO, nomePeloLink } from "../../../lib/appDaLoja";

// O link com o nome da loja é o "app" da loja: instalado na tela do celular, abre direto no cardápio dela,
// com o nome e a cor da loja (o manifesto vem de /loja/<link>/manifest).
export async function generateMetadata({ params }: { params: Promise<{ loja: string }> }): Promise<Metadata> {
  const { loja } = await params;
  const link = String(loja ?? "").toLowerCase();
  if (!LINK_VALIDO.test(link)) return { title: "Faça seu pedido" };
  return {
    title: "Faça seu pedido",
    manifest: `/loja/${link}/manifest`,
    appleWebApp: { capable: true, title: nomePeloLink(link), statusBarStyle: "default" },
  };
}

export default function LojaLayout({ children }: { children: React.ReactNode }) {
  return children;
}
