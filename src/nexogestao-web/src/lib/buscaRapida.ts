// Busca enquanto digita: a cada letra ou número a lista já mostra o que combina.
// Tudo aqui é função pura (sem tela), para ter teste automático. A lista vem já carregada da empresa
// aberta, então nada sai do aparelho e nenhuma empresa vê dado de outra.

/** "Coração" e "CORACAO" viram "coracao": sem acento, minúsculo e com um espaço só entre as palavras. */
export function semAcento(texto: string | null | undefined): string {
  return (texto ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/\s+/g, " ").trim();
}

function soDigitos(texto: string | null | undefined): string {
  return (texto ?? "").replace(/\D/g, "");
}

/**
 * O texto digitado combina com algum dos campos? Cada palavra digitada tem que aparecer em algum campo
 * ("kit je" acha "Kit Jesus"). Número também acha telefone escrito com parênteses e traço ("1699" acha "(16) 99...").
 */
export function combina(texto: string, campos: (string | null | undefined)[]): boolean {
  // Em qualquer busca do sistema: "/" mostra tudo e "/maria" mostra tudo que combina com "maria".
  const digitado = texto.trim();
  const termo = digitado.startsWith("/") ? digitado.slice(1) : texto;
  const palavras = semAcento(termo).split(" ").filter(Boolean);
  if (palavras.length === 0) return true;
  const limpos = campos.map(semAcento);
  const digitos = campos.map(soDigitos);
  return palavras.every((palavra) => {
    if (limpos.some((c) => c.includes(palavra))) return true;
    const numero = soDigitos(palavra);
    return numero.length > 0 && /^[\d()+.\-]+$/.test(palavra) && digitos.some((d) => d.includes(numero));
  });
}

/** Nota de quanto o nome combina: quanto menor, mais para cima na lista. */
function nota(texto: string, nome: string, codigo: string | null | undefined): number {
  const alvo = semAcento(texto);
  const n = semAcento(nome);
  const c = semAcento(codigo);
  if (c && c === alvo) return 0;
  if (n === alvo) return 1;
  if (n.startsWith(alvo)) return 2;
  if (c && c.startsWith(alvo)) return 3;
  if (n.split(" ").some((p) => p.startsWith(alvo))) return 4;
  return 5;
}

export interface ItemDeBusca {
  id: number;
  nome: string;
  codigoBarras?: string | null;
  itensCombo?: { nome?: string | null }[] | null;
}

/**
 * Sugestões de produto para o campo "Código de barras ou nome": uma letra já basta ("K" mostra tudo com K).
 * Procura no nome, no código e no nome dos itens de um combo. O que começa com o texto vem primeiro.
 * Digitar "/" mostra todos os produtos (sem limite), para escolher na lista; "/kit" mostra todos com "kit".
 */
export function sugerirProdutos<T extends ItemDeBusca>(produtos: T[], texto: string, limite = 8): T[] {
  const digitado = texto.trim();
  const mostrarTodos = digitado.startsWith("/");
  const termo = mostrarTodos ? digitado.slice(1).trim() : digitado;
  if (!mostrarTodos && !semAcento(termo)) return [];
  return produtos
    .filter((p) => !termo || combina(termo, [p.nome, p.codigoBarras, ...(p.itensCombo ?? []).map((i) => i.nome)]))
    .map((p, ordem) => ({ p, ordem, nota: termo ? nota(termo, p.nome, p.codigoBarras) : 5 }))
    .sort((a, b) => a.nota - b.nota || a.p.nome.localeCompare(b.p.nome, "pt-BR") || a.ordem - b.ordem)
    .slice(0, mostrarTodos ? produtos.length : limite)
    .map((x) => x.p);
}

/** Filtra qualquer lista enquanto digita, sem ligar para acento e maiúscula. Vazio ou "/" devolve tudo. */
export function filtrarPorTexto<T>(itens: T[], texto: string, campos: (item: T) => (string | number | null | undefined)[]): T[] {
  if (!semAcento(texto)) return itens;
  return itens.filter((i) => combina(texto, campos(i).map((c) => (c == null ? c : String(c)))));
}

/** Linhas prontas para a lista do campo: nome (🎁 no combo) e o preço do lado. */
export function linhasDeProduto<T extends ItemDeBusca & { preco: number; ehCombo?: boolean }>(
  produtos: T[],
  texto: string,
  limite = 8,
): { id: number; titulo: string; detalhe: string }[] {
  return sugerirProdutos(produtos, texto, limite).map((p) => ({
    id: p.id,
    titulo: `${p.ehCombo ? "🎁 " : ""}${p.nome}`,
    detalhe: `R$ ${p.preco.toFixed(2).replace(".", ",")}`,
  }));
}
