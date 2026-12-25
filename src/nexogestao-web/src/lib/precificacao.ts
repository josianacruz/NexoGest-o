// Precificação do cadastro de produto (depósito e varejo): custo, markup, preço de venda, margem real e lucro.
// Markup = acréscimo em cima do custo. Margem = o pedaço da venda que sobra depois de pagar o custo.
// Ex.: custo R$ 10,45 e venda R$ 20,00 -> markup 91,4%, margem 47,8% e lucro R$ 9,55.
// Tudo aqui é função pura (sem tela), para ter teste automático. Sem import de outros arquivos.

/** Valor em centavos, para não errar conta com vírgula (0,1 + 0,2 não dá 0,3 exato no computador). */
const centavos = (valor: number) => (Number.isFinite(valor) && valor > 0 ? Math.round(valor * 100) : 0);

/** Arredonda em 1 casa (91,39 -> 91,4). */
const umaCasa = (valor: number) => Math.round(valor * 10) / 10;

/** Markup em %: quanto a venda está acima do custo. Sem custo, fica 0 (não dá para dividir por zero). */
export function markupPercentual(custo: number, venda: number): number {
  const c = centavos(custo);
  const v = centavos(venda);
  if (c === 0 || v === 0) return 0;
  return umaCasa(((v - c) * 100) / c);
}

/** Margem real em %: quanto da venda sobra. Sem custo ou sem venda, fica 0 (como pede o cadastro). */
export function margemReal(custo: number, venda: number): number {
  const c = centavos(custo);
  const v = centavos(venda);
  if (c === 0 || v === 0) return 0;
  return umaCasa(((v - c) * 100) / v);
}

/** Lucro em R$ por unidade vendida. Sem custo, fica 0, para não mostrar um lucro que não existe. */
export function lucroEmReais(custo: number, venda: number): number {
  const c = centavos(custo);
  const v = centavos(venda);
  if (c === 0 || v === 0) return 0;
  return (v - c) / 100;
}

/** Preço de venda a partir do custo e do markup: R$ 10,45 com 91,4% dá R$ 20,00. */
export function vendaPeloMarkup(custo: number, markup: number): number {
  const c = centavos(custo);
  if (c === 0 || !Number.isFinite(markup)) return 0;
  return Math.max(0, Math.round(c * (1 + markup / 100))) / 100;
}

/** A venda está abaixo do custo (prejuízo). Só avisa quando os dois foram preenchidos. */
export function vendeComPrejuizo(custo: number, venda: number): boolean {
  const c = centavos(custo);
  const v = centavos(venda);
  return c > 0 && v > 0 && v < c;
}

const numero = (texto: string | number | null | undefined) => {
  if (typeof texto === "number") return texto;
  const n = Number(String(texto ?? "").trim().replace(",", "."));
  return Number.isFinite(n) ? n : 0;
};

/** Texto do campo Markup a partir do custo e da venda ("91.4"); vazio quando não dá para calcular. */
export function textoDoMarkup(custo: string | number, venda: string | number): string {
  const c = numero(custo);
  const v = numero(venda);
  if (centavos(c) === 0 || centavos(v) === 0) return "";
  return String(markupPercentual(c, v));
}

/** Texto do campo Preço de venda a partir do custo e do markup ("20.00"); vazio quando falta o custo ou o markup. */
export function textoDaVenda(custo: string | number, markup: string): string {
  const c = numero(custo);
  if (centavos(c) === 0 || !String(markup ?? "").trim()) return "";
  return vendaPeloMarkup(c, numero(markup)).toFixed(2);
}

const porcento = (valor: number) => `${valor.toFixed(1).replace(".", ",")}%`;
const reais = (valor: number) => `R$ ${valor.toFixed(2).replace(".", ",")}`;

/** Resumo que aparece embaixo dos campos: "Margem real: 47,8% | Lucro: R$ 9,55". */
export function resumoDaPrecificacao(custo: string | number, venda: string | number): { texto: string; prejuizo: boolean; semCusto: boolean } {
  const c = numero(custo);
  const v = numero(venda);
  return {
    texto: `Margem real: ${porcento(margemReal(c, v))} | Lucro: ${reais(lucroEmReais(c, v))}`,
    prejuizo: vendeComPrejuizo(c, v),
    semCusto: centavos(c) === 0,
  };
}

/** A precificação aparece só no cadastro do Comércio (loja de revenda/varejo e depósito de bebidas). */
export function mostraPrecificacao(tipoNegocio: string | number | null | undefined, ramo: string): boolean {
  if (tipoNegocio === 0 || (typeof tipoNegocio === "string" && tipoNegocio.toLowerCase() === "comercio")) return true;
  // Empresa antiga sem tipo gravado: vale o ramo deduzido pelos módulos.
  return (tipoNegocio === null || tipoNegocio === undefined) && ramo === "Loja";
}
