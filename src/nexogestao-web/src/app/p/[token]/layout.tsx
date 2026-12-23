import type { Metadata } from "next";
import { buscarProdutoDaPrevia, metadadosDoProduto } from "../../interesse/[token]/_previa";

// Título e texto do cartão que aparece quando o link do produto é enviado (a imagem vem de opengraph-image.tsx).
export async function generateMetadata({ params }: { params: Promise<{ token: string }> }): Promise<Metadata> {
  const { token } = await params;
  return metadadosDoProduto(await buscarProdutoDaPrevia(token));
}

export default function InteresseLayout({ children }: { children: React.ReactNode }) {
  return children;
}
