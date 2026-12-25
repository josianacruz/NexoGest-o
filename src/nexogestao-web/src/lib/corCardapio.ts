// Cor do cardápio: a dona escolhe a cor que quer; se não escolher, o cardápio
// sugere a cor predominante da foto do produto (a primeira foto com cor viva).

export const COR_PADRAO_CARDAPIO = "#b45309"; // âmbar de lanchonete, quando não há foto nem escolha

export function corValida(cor: string | null | undefined): string | null {
  return cor && /^#[0-9a-fA-F]{6}$/.test(cor) ? cor.toLowerCase() : null;
}

// Texto branco ou escuro, o que der para ler em cima da cor.
export function textoSobre(cor: string): string {
  const n = parseInt(cor.slice(1), 16);
  const [r, g, b] = [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  return (0.299 * r + 0.587 * g + 0.114 * b) / 255 > 0.62 ? "#2F3036" : "#FFFFFF";
}

// Cor predominante viva de uma foto: lê a imagem pequena num canvas e fica com
// a cor mais comum que não seja branco, preto nem cinza (fundo/prato não contam).
export async function corPredominanteDaFoto(fotoUrl: string): Promise<string | null> {
  try {
    const img = new Image();
    img.crossOrigin = "anonymous";
    await new Promise<void>((ok, erro) => {
      img.onload = () => ok();
      img.onerror = () => erro(new Error("foto"));
      img.src = fotoUrl;
    });
    const lado = 48;
    const canvas = document.createElement("canvas");
    canvas.width = lado;
    canvas.height = lado;
    const ctx = canvas.getContext("2d");
    if (!ctx) return null;
    ctx.drawImage(img, 0, 0, lado, lado);
    const dados = ctx.getImageData(0, 0, lado, lado).data;
    const baldes = new Map<string, { n: number; r: number; g: number; b: number }>();
    for (let i = 0; i < dados.length; i += 4) {
      const [r, g, b, a] = [dados[i], dados[i + 1], dados[i + 2], dados[i + 3]];
      if (a < 200) continue;
      const maior = Math.max(r, g, b), menor = Math.min(r, g, b);
      if (maior - menor < 36 || maior > 242 || maior < 28) continue; // cinza, branco ou preto
      const chave = `${r >> 5}-${g >> 5}-${b >> 5}`;
      const balde = baldes.get(chave) ?? { n: 0, r: 0, g: 0, b: 0 };
      balde.n++; balde.r += r; balde.g += g; balde.b += b;
      baldes.set(chave, balde);
    }
    const melhor = [...baldes.values()].sort((x, y) => y.n - x.n)[0];
    if (!melhor) return null;
    const hex = (v: number) => Math.round(v / melhor.n).toString(16).padStart(2, "0");
    return `#${hex(melhor.r)}${hex(melhor.g)}${hex(melhor.b)}`;
  } catch {
    return null; // foto de outro site sem permissão de leitura: fica a cor padrão
  }
}

// Primeira foto com cor viva, na ordem dos produtos do cardápio.
export async function corSugeridaPelasFotos(fotos: (string | null | undefined)[]): Promise<string | null> {
  for (const foto of fotos.slice(0, 6)) {
    if (!foto) continue;
    const cor = await corPredominanteDaFoto(foto);
    if (cor) return cor;
  }
  return null;
}
