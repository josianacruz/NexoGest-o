// Modo balcão da Nova venda: o caixa de computador, com leitor USB, teclado e tela grande.
// Tudo aqui é função pura (sem tela), para ter teste automático. A venda em si (carrinho, desconto, Pix, caixa
// aberto, combos e estoque) continua sendo a mesma da Nova venda: o modo balcão só muda o jeito de mostrar e de digitar.

/**
 * Tela onde o balcão cabe: computador, notebook e tablet deitado (a partir de 900 de largura e 560 de altura).
 * Celular deitado é largo, mas baixo demais (uns 400 de altura), então fica de fora. Tablet em pé também.
 */
export const LARGURA_BALCAO = 900;
export const ALTURA_BALCAO = 560;

/** Preferência guardada neste aparelho: "simples" quando a pessoa preferiu a Nova venda de sempre. */
export const CHAVE_MODO_BALCAO = "nexo_modo_balcao";

export function cabeBalcao(largura: number, altura: number): boolean {
  return largura >= LARGURA_BALCAO && altura >= ALTURA_BALCAO;
}

/**
 * Sem escolha guardada, abre sozinho onde cabe; no celular e no tablet em pé fica a Nova venda de sempre.
 * O botão de trocar vale em qualquer aparelho: "balcao" liga (no celular, uma coluna só) e "simples" desliga.
 */
export function modoBalcaoLigado(largura: number, altura: number, preferencia: string | null | undefined): boolean {
  if (preferencia === "balcao") return true;
  if (preferencia === "simples") return false;
  return cabeBalcao(largura, altura);
}

export const QTD_MAXIMA_RAPIDA = 9999;

export type QuantidadeRapida =
  | { ok: true; quantidade: number; texto: string }
  | { ok: false; erro: string };

/**
 * "3*7894900011517" ou "3*coca" põe 3 de uma vez. Sem o "*", a quantidade é 1 e o texto vai inteiro.
 * Só conta o "*" com número antes (o leitor USB nunca manda "*", então código lido não muda).
 */
export function lerQuantidadeRapida(bruto: string | null | undefined): QuantidadeRapida {
  const t = (bruto ?? "").trim();
  const m = /^(\d+)\s*\*\s*(.*)$/.exec(t);
  if (!m) return { ok: true, quantidade: 1, texto: t };
  const quantidade = Number(m[1]);
  const texto = m[2].trim();
  if (!texto) return { ok: false, erro: `Depois do "${m[1]}*", bipe o código ou digite o nome do produto.` };
  if (!Number.isInteger(quantidade) || quantidade < 1) return { ok: false, erro: "A quantidade antes do * precisa ser 1 ou mais." };
  if (quantidade > QTD_MAXIMA_RAPIDA) return { ok: false, erro: `A quantidade pode ser no máximo ${QTD_MAXIMA_RAPIDA}.` };
  return { ok: true, quantidade, texto };
}

export type AcaoDoBalcao = "finalizar" | "pix" | "dinheiro" | "debito" | "credito" | "fiado" | "buscar" | "desfazer";

/**
 * Atalhos de teclado do balcão. F5 fica livre (recarregar a página).
 * Muitos notebooks usam as teclas F para brilho e volume (só chegam à página com Fn), então cada atalho com F
 * também tem um jeito sem F: Ctrl+Enter fecha a venda e Alt+1 a Alt+5 escolhem o pagamento.
 */
export const ATALHOS: { tecla: string; outra?: string; acao: AcaoDoBalcao; rotulo: string }[] = [
  { tecla: "F2", outra: "Ctrl+Enter", acao: "finalizar", rotulo: "Finalizar venda" },
  { tecla: "F3", acao: "buscar", rotulo: "Voltar para a busca" },
  { tecla: "F4", outra: "Alt+1", acao: "pix", rotulo: "Pix" },
  { tecla: "F6", outra: "Alt+2", acao: "dinheiro", rotulo: "Dinheiro" },
  { tecla: "F7", outra: "Alt+3", acao: "debito", rotulo: "Débito" },
  { tecla: "F8", outra: "Alt+4", acao: "credito", rotulo: "Crédito" },
  { tecla: "F9", outra: "Alt+5", acao: "fiado", rotulo: "Fiado" },
  { tecla: "Esc", acao: "desfazer", rotulo: "Tirar o último item" },
];

/**
 * Uma letra só escolhe o pagamento, quando o cursor não está num campo de texto (na busca, a letra é o começo do
 * nome do produto). Enter com a busca vazia leva o cursor para o pagamento; lá, a letra escolhe e Enter fecha.
 */
export const LETRAS_DO_PAGAMENTO: Record<string, AcaoDoBalcao> = { p: "pix", d: "dinheiro", b: "debito", c: "credito", f: "fiado" };
export const LETRA_DA_FORMA: Record<string, string> = { PIX: "P", Dinheiro: "D", "Débito": "B", "Crédito": "C", Fiado: "F" };

// Alt + número, pela tecla física (no Mac o Alt troca o caractere, então vale o código da tecla).
const ALT_NUMERO: Record<string, AcaoDoBalcao> = { Digit1: "pix", Digit2: "dinheiro", Digit3: "debito", Digit4: "credito", Digit5: "fiado" };
const ALT_NUMERO_TECLADO: Record<string, AcaoDoBalcao> = { Numpad1: "pix", Numpad2: "dinheiro", Numpad3: "debito", Numpad4: "credito", Numpad5: "fiado" };

export const FORMA_DO_ATALHO: Partial<Record<AcaoDoBalcao, string>> = {
  pix: "PIX",
  dinheiro: "Dinheiro",
  debito: "Débito",
  credito: "Crédito",
  fiado: "Fiado",
};

/**
 * Qual atalho a tecla aperta. `noCampoDeTexto`: o foco está em outro campo (desconto, troco, cliente...).
 * Ali o Esc não tira item (só a busca e o fundo da tela tiram), mas as teclas F continuam valendo.
 */
export function atalhoDaTecla(
  tecla: { key: string; code?: string; ctrlKey?: boolean; altKey?: boolean; metaKey?: boolean; shiftKey?: boolean },
  noCampoDeTexto = false,
  foraDosCampos = false,
): AcaoDoBalcao | null {
  // Letra sozinha, fora de qualquer campo de texto (a busca também é campo): escolhe o pagamento.
  if (foraDosCampos && !tecla.ctrlKey && !tecla.altKey && !tecla.metaKey && tecla.key.length === 1) {
    const letra = LETRAS_DO_PAGAMENTO[tecla.key.toLowerCase()];
    if (letra) return letra;
  }
  // Ctrl+Enter (ou Cmd+Enter no Mac) fecha a venda, de qualquer campo.
  if ((tecla.ctrlKey || tecla.metaKey) && !tecla.altKey && tecla.key === "Enter") return "finalizar";
  // Alt+1 a Alt+4 escolhem o pagamento (sem Ctrl, para não brigar com o AltGr do teclado brasileiro).
  if (tecla.altKey && !tecla.ctrlKey && !tecla.metaKey && tecla.code) {
    return ALT_NUMERO[tecla.code] ?? ALT_NUMERO_TECLADO[tecla.code] ?? null;
  }
  if (tecla.ctrlKey || tecla.altKey || tecla.metaKey) return null;
  if (tecla.key === "Escape") return noCampoDeTexto ? null : "desfazer";
  const achado = ATALHOS.find((a) => a.tecla !== "Esc" && a.tecla === tecla.key);
  return achado?.acao ?? null;
}

export interface LinhaDoBalcao {
  produtoId: number;
  quantidade: number;
}

/**
 * Esc tira o último que entrou: desfaz a última leitura (com a quantidade que ela pôs, "3*" tira os 3).
 * Sem leitura guardada (ex.: depois de mexer no + e −), tira a linha de cima, que é a mais nova.
 * Devolve o carrinho novo, a pilha que sobrou e o que saiu (para mostrar o aviso).
 */
export function desfazerUltimo<T extends LinhaDoBalcao>(
  carrinho: T[],
  pilha: LinhaDoBalcao[],
): { carrinho: T[]; pilha: LinhaDoBalcao[]; tirado: { produtoId: number; quantidade: number } | null } {
  const resto = [...pilha];
  while (resto.length > 0) {
    const ultimo = resto.pop()!;
    const linha = carrinho.find((i) => i.produtoId === ultimo.produtoId);
    if (!linha) continue; // a linha já saiu por outro caminho (remover, limpar)
    const tirar = Math.min(ultimo.quantidade, linha.quantidade);
    const novo = carrinho
      .map((i) => (i.produtoId === linha.produtoId ? { ...i, quantidade: i.quantidade - tirar } : i))
      .filter((i) => i.quantidade > 0);
    return { carrinho: novo, pilha: resto, tirado: { produtoId: linha.produtoId, quantidade: tirar } };
  }
  if (carrinho.length === 0) return { carrinho, pilha: [], tirado: null };
  const [primeira, ...outras] = carrinho;
  return { carrinho: outras, pilha: [], tirado: { produtoId: primeira.produtoId, quantidade: primeira.quantidade } };
}

/** Quantas unidades tem na venda (o balcão mostra "5 itens" embaixo do total). */
export function unidadesNoCarrinho(carrinho: { quantidade: number }[]): number {
  return carrinho.reduce((s, i) => s + i.quantidade, 0);
}
