import { TAMANHO_PREVIA_PRODUTO, buscarProdutoDaPrevia, imagemDoProduto } from "../../interesse/[token]/_previa";

export const alt = "Foto do produto";
export const size = TAMANHO_PREVIA_PRODUTO;
export const contentType = "image/png";

export default async function Image({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  return imagemDoProduto(await buscarProdutoDaPrevia(token));
}
