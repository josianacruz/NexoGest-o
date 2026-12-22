// Código de barras do produto: regras usadas pela câmera do celular, pelo leitor USB e por quem digita.
// Tudo aqui é função pura (sem tela), para ter teste automático.

export const MAX_CODIGO = 32;

/** Tira espaços e quebras de linha (o leitor USB manda Enter no fim) e põe em maiúsculas. Zero à esquerda fica. */
export function normalizarCodigo(bruto: string | null | undefined): string {
  return (bruto ?? "").replace(/\s+/g, "").toUpperCase();
}

/** Mensagem para mostrar quando o código não serve, ou null quando serve. Mesmas regras da API. */
export function erroDoCodigo(codigo: string): string | null {
  if (!codigo) return "Leia ou digite o código.";
  if (codigo.length > MAX_CODIGO) return `O código pode ter no máximo ${MAX_CODIGO} caracteres.`;
  if (!/^[A-Z0-9.\-]+$/.test(codigo)) return "O código só pode ter letras, números, ponto e hífen.";
  return null;
}

/**
 * Confere o último dígito dos códigos de mercado (EAN-8, UPC-A, EAN-13, GTIN-14).
 * A câmera às vezes lê um número errado num código amassado; esse dígito pega quase todos esses erros.
 * Códigos internos da loja (com letras ou de outro tamanho) não têm essa conta: devolve true.
 */
export function digitoVerificadorOk(codigo: string): boolean {
  if (!/^\d+$/.test(codigo) || ![8, 12, 13, 14].includes(codigo.length)) return true;
  const digitos = codigo.split("").map(Number);
  const verificador = digitos.pop()!;
  // Da direita para a esquerda (sem o verificador): peso 3, 1, 3, 1...
  const soma = digitos.reverse().reduce((s, d, i) => s + d * (i % 2 === 0 ? 3 : 1), 0);
  return (10 - (soma % 10)) % 10 === verificador;
}

export interface ProdutoComCodigo {
  id: number;
  nome: string;
  preco: number;
  codigoBarras?: string | null;
}

export function acharPorCodigo<T extends ProdutoComCodigo>(produtos: T[], codigo: string): T | undefined {
  const alvo = normalizarCodigo(codigo);
  if (!alvo) return undefined;
  return produtos.find((p) => p.codigoBarras && normalizarCodigo(p.codigoBarras) === alvo);
}

/**
 * Texto que parece código de barras (e não nome de produto): sem espaço, só letras/números/ponto/hífen
 * e com pelo menos um número. "7894900011517" e "LOJA-01" sim; "Jesus" e "Coca Cola" não.
 */
export function pareceCodigo(texto: string): boolean {
  const t = (texto ?? "").trim();
  return t.length >= 3 && t.length <= MAX_CODIGO && /^[A-Za-z0-9.\-]+$/.test(t) && /\d/.test(t);
}

function semAcento(texto: string): string {
  return texto.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/\s+/g, " ").trim();
}

export type ResultadoDaBusca<T> =
  | { tipo: "produto"; produto: T; porNome: boolean }
  | { tipo: "varios"; produtos: T[] }
  | { tipo: "codigoNovo"; codigo: string }
  | { tipo: "nada" };

/**
 * O campo da venda aceita código (câmera, leitor USB ou digitado) e também o nome do produto.
 * Ordem: código cadastrado → nome igual → nome que começa ou contém o texto.
 * Só oferece cadastrar produto novo quando o texto parece código e nada foi achado.
 */
export function buscarPorCodigoOuNome<T extends ProdutoComCodigo>(produtos: T[], texto: string): ResultadoDaBusca<T> {
  const bruto = (texto ?? "").trim();
  if (!bruto) return { tipo: "nada" };

  const porCodigo = acharPorCodigo(produtos, bruto);
  if (porCodigo) return { tipo: "produto", produto: porCodigo, porNome: false };

  const alvo = semAcento(bruto);
  if (alvo.length >= 2) {
    const iguais = produtos.filter((p) => semAcento(p.nome) === alvo);
    if (iguais.length === 1) return { tipo: "produto", produto: iguais[0], porNome: true };
    if (iguais.length > 1) return { tipo: "varios", produtos: iguais };
    const comecam = produtos.filter((p) => semAcento(p.nome).startsWith(alvo));
    const contem = comecam.length > 0 ? comecam : produtos.filter((p) => semAcento(p.nome).includes(alvo));
    if (contem.length === 1) return { tipo: "produto", produto: contem[0], porNome: true };
    if (contem.length > 1) return { tipo: "varios", produtos: contem };
  }

  const codigo = normalizarCodigo(bruto);
  if (pareceCodigo(bruto) && !erroDoCodigo(codigo)) return { tipo: "codigoNovo", codigo };
  return { tipo: "nada" };
}

/** Outro produto que já usa esse código (o produto em edição não conta). Undefined quando o código está livre. */
export function produtoComMesmoCodigo<T extends ProdutoComCodigo>(produtos: T[], codigo: string | null | undefined, ignorarId?: number | null): T | undefined {
  return acharPorCodigo(
    produtos.filter((p) => p.id !== ignorarId),
    codigo ?? "",
  );
}

export interface LinhaCarrinho {
  produtoId: number;
  nome: string;
  precoUnitario: number;
  quantidade: number;
}

/** Ler o mesmo produto de novo soma 1 na mesma linha (não cria linha repetida). O mais novo sobe para o topo. */
export function somarNoCarrinho(carrinho: LinhaCarrinho[], produto: ProdutoComCodigo, quantidade = 1): LinhaCarrinho[] {
  const existente = carrinho.find((i) => i.produtoId === produto.id);
  if (existente) {
    const somado = { ...existente, quantidade: existente.quantidade + quantidade };
    return [somado, ...carrinho.filter((i) => i.produtoId !== produto.id)];
  }
  return [{ produtoId: produto.id, nome: produto.nome, precoUnitario: produto.preco, quantidade }, ...carrinho];
}

/** Botões + e − da linha. Chegar a zero tira a linha. */
export function mudarQuantidadeNoCarrinho(carrinho: LinhaCarrinho[], produtoId: number, delta: number): LinhaCarrinho[] {
  return carrinho
    .map((i) => (i.produtoId === produtoId ? { ...i, quantidade: i.quantidade + delta } : i))
    .filter((i) => i.quantidade > 0);
}

/**
 * A câmera lê o mesmo código várias vezes por segundo enquanto ele está na frente dela.
 * Só conta de novo depois de `janelaMs` sem ler aquele código (tempo de tirar e pôr o produto de volta).
 */
export function leituraRepetida(
  ultima: { codigo: string; quando: number } | null,
  codigo: string,
  agora: number,
  janelaMs = 1500,
): boolean {
  return !!ultima && ultima.codigo === codigo && agora - ultima.quando < janelaMs;
}

// ── Sugestão de nome pelo Open Food Facts ─────────────────────────────────────
// Base pública e gratuita de produtos (forte em comida, bebida, higiene e limpeza), sem conta nem chave.
// Só o código vai para lá. Quando não acha, a pessoa digita o nome normalmente.

export function urlDaSugestao(codigo: string): string | null {
  if (!/^\d{8,14}$/.test(codigo)) return null; // só códigos de mercado; código interno da loja não existe lá
  return `https://world.openfoodfacts.org/api/v2/product/${codigo}.json?fields=product_name_pt,product_name,generic_name_pt,brands,quantity`;
}

interface RespostaOff {
  status?: number;
  product?: {
    product_name_pt?: string;
    product_name?: string;
    generic_name_pt?: string;
    brands?: string;
    quantity?: string;
  };
}

/** Monta um nome curto, tipo "Refrigerante Coca-Cola 2 L", a partir da resposta. Null quando não tem nome. */
export function nomeDaSugestao(resposta: unknown): string | null {
  const r = resposta as RespostaOff | null;
  if (!r || r.status !== 1 || !r.product) return null;
  const p = r.product;
  const nome = (p.product_name_pt || p.product_name || p.generic_name_pt || "").trim();
  if (!nome) return null;
  const marca = (p.brands ?? "").split(",")[0]?.trim() ?? "";
  const quantidade = (p.quantity ?? "").trim();
  const partes = [nome];
  if (marca && !nome.toLowerCase().includes(marca.toLowerCase())) partes.push(marca);
  if (quantidade && !nome.toLowerCase().includes(quantidade.toLowerCase())) partes.push(quantidade);
  return partes.join(" ").replace(/\s+/g, " ").slice(0, 120);
}

/** Busca a sugestão com limite de tempo. Qualquer falha (sem internet, fora do ar) vira null, sem erro na tela. */
export async function buscarSugestaoDeNome(codigo: string, esperaMs = 5000): Promise<string | null> {
  const url = urlDaSugestao(codigo);
  if (!url) return null;
  const controle = new AbortController();
  const timer = setTimeout(() => controle.abort(), esperaMs);
  try {
    const res = await fetch(url, { signal: controle.signal });
    if (!res.ok) return null;
    return nomeDaSugestao(await res.json());
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}
