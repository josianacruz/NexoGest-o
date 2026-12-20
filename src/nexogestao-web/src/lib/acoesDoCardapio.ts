// Tela "Cardápio de serviços": um botão principal (WhatsApp) e as outras saídas juntas, pequenas, em "Mais opções".
export type AcaoCardapio = "imagem" | "pdf" | "compartilhar" | "copiar";

export const ROTULO_ACAO: Record<AcaoCardapio, { icone: string; texto: string }> = {
  imagem: { icone: "🖼️", texto: "Imagem" },
  pdf: { icone: "📄", texto: "PDF" },
  compartilhar: { icone: "📲", texto: "Compartilhar" },
  copiar: { icone: "🔗", texto: "Copiar link" },
};

// "Compartilhar" só aparece no celular que sabe mandar imagem direto para outro app.
export function maisOpcoes(podeCompartilhar: boolean): AcaoCardapio[] {
  return podeCompartilhar ? ["imagem", "pdf", "compartilhar", "copiar"] : ["imagem", "pdf", "copiar"];
}
