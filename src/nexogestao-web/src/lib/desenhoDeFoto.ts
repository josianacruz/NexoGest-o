// Conta pura para desenhar a foto na imagem gerada, do mesmo jeito que aparece na tela ("object-fit: cover"):
// a foto enche a caixa toda e o que sobra é cortado igualmente dos dois lados, como uma foto 10x15 num porta-retrato quadrado.
export function recorteCover(larguraFoto: number, alturaFoto: number, larguraCaixa: number, alturaCaixa: number) {
  if (!(larguraFoto > 0 && alturaFoto > 0 && larguraCaixa > 0 && alturaCaixa > 0)) return { sx: 0, sy: 0, sw: larguraFoto, sh: alturaFoto };
  const escala = Math.max(larguraCaixa / larguraFoto, alturaCaixa / alturaFoto);
  const sw = larguraCaixa / escala;
  const sh = alturaCaixa / escala;
  return { sx: (larguraFoto - sw) / 2, sy: (alturaFoto - sh) / 2, sw, sh };
}

// Posição da foto dentro da arte, já no tamanho da imagem final. A arte na tela pode estar encolhida
// (prévia menor no celular), então primeiro desfaz o encolhimento e depois multiplica pela ampliação da imagem final.
export function caixaNaImagem(
  arte: { left: number; top: number; width: number },
  foto: { left: number; top: number; width: number; height: number },
  larguraRealDaArte: number,
  ampliacao: number
) {
  const encolhimento = arte.width / larguraRealDaArte || 1;
  return {
    x: ((foto.left - arte.left) / encolhimento) * ampliacao,
    y: ((foto.top - arte.top) / encolhimento) * ampliacao,
    w: (foto.width / encolhimento) * ampliacao,
    h: (foto.height / encolhimento) * ampliacao,
  };
}
