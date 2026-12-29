// Passo a passo em cima da tela: acha o botão ou campo de verdade pelo texto que aparece nele.
// Só funções puras aqui (os testes rodam sem navegador); quem mexe na tela é o GuiaNaTela.tsx.

// Tira acento, emoji, sinais (+, −, ›) e espaços sobrando: "+ Novo produto" e "novo produto" ficam iguais.
export function normalizarRotulo(texto: string): string {
  return texto
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

// Um passo pode aceitar mais de um nome, separados por "|", do preferido para o reserva
// (ex.: "Preço de venda (R$)|Preço", porque o rótulo muda conforme o tipo de produto).
export function nomesDoPasso(rotulo: string): string[] {
  return rotulo
    .split("|")
    .map((r) => normalizarRotulo(r))
    .filter(Boolean);
}

// Quanto o texto de um elemento da tela combina com o nome procurado (0 = não é ele).
// Igual vale mais que "começa com", que vale mais que "tem as palavras no meio".
// Texto muito maior que o nome (um cartão inteiro, por exemplo) quase não conta.
export function notaDoTexto(textoDoElemento: string, rotulo: string): number {
  const el = normalizarRotulo(textoDoElemento);
  if (!el) return 0;
  let melhor = 0;
  nomesDoPasso(rotulo).forEach((nome, i) => {
    const reserva = i * 0.1; // o primeiro nome da lista ganha o empate
    let n = 0;
    if (el === nome) n = 3;
    else if (el.startsWith(`${nome} `)) n = 2;
    else if (` ${el} `.includes(` ${nome} `)) n = 1;
    if (n > 0 && el.length > nome.length + 40) n = 0.3;
    if (n > 0) melhor = Math.max(melhor, n - reserva);
  });
  return melhor;
}

// Escolhe o melhor elemento entre os candidatos (texto de cada um), ou -1 se nenhum serve.
// Em empate fica o que vem por último na página: janelas abertas ficam no fim e são o que a pessoa vê.
export function melhorCandidato(textos: string[], rotulo: string): number {
  let indice = -1;
  let nota = 0;
  textos.forEach((t, i) => {
    const n = notaDoTexto(t, rotulo);
    if (n > 0 && n >= nota) {
      nota = n;
      indice = i;
    }
  });
  return indice;
}
