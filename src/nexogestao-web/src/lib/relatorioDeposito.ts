// Relatórios do Depósito: a API manda uma tabela simples (colunas com o tipo + linhas) e aqui ela vira
// texto na tela, PDF (paisagem, cabe mais colunas) ou planilha .csv que abre no Excel com acento e vírgula certos.

export interface ColunaRelatorio {
  nome: string;
  tipo: "texto" | "numero" | "reais" | "data" | "dia"; // dia = só a data, sem hora (vencimento, prazo)
}
export type Celula = string | number | null;
export interface Relatorio {
  titulo: string;
  periodo: string;
  colunas: ColunaRelatorio[];
  linhas: Celula[][];
  resumo: string;
  // Ficha Kardex: as opções quando a busca acha mais de um produto, e o produto da ficha.
  opcoes?: { id: number; nome: string; codigo?: string | null }[] | null;
  produto?: { id: number; nome: string; codigo?: string | null };
}

export function formatarCelula(c: Celula, tipo: ColunaRelatorio["tipo"]): string {
  if (c === null || c === undefined || c === "") return "";
  if (tipo === "reais") return Number(c).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
  if (tipo === "numero") return (Math.round(Number(c) * 100) / 100).toLocaleString("pt-BR");
  // Dia sem hora vem como "2026-12-05": lê os números direto, sem fuso, para não virar o dia anterior.
  if (tipo === "dia") {
    const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(c));
    return m ? `${m[3]}/${m[2]}/${m[1]}` : String(c);
  }
  if (tipo === "data") return new Date(String(c)).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" });
  return String(c);
}

// Planilha: separador ";" e vírgula decimal (Excel em português), com BOM para os acentos abrirem certos.
export function gerarCsv(r: Relatorio): Blob {
  const campo = (t: string) => (/[";\n\r]/.test(t) ? `"${t.replace(/"/g, '""')}"` : t);
  // Evita que um texto começando com = + - @ vire fórmula no Excel.
  const seguro = (t: string) => (/^[=+\-@\t\r]/.test(t) ? `'${t}` : t);
  const valor = (c: Celula, tipo: ColunaRelatorio["tipo"]) => {
    if (c === null || c === undefined) return "";
    if (tipo === "numero" || tipo === "reais") return String(Math.round(Number(c) * 10000) / 10000).replace(".", ",");
    if (tipo === "data" || tipo === "dia") return formatarCelula(c, tipo);
    return campo(seguro(String(c)));
  };
  const linhas = [r.colunas.map((c) => campo(c.nome)).join(";"), ...r.linhas.map((l) => l.map((c, i) => valor(c, r.colunas[i].tipo)).join(";"))];
  return new Blob(["\uFEFF" + linhas.join("\r\n")], { type: "text/csv;charset=utf-8" });
}

export async function gerarPdfDoRelatorio(loja: string, r: Relatorio): Promise<Blob> {
  const { jsPDF } = await import("jspdf");
  const doc = new jsPDF({ unit: "mm", format: "a4", orientation: "landscape" });
  doc.setProperties({ title: r.titulo });
  const largura = 297 - 24;
  // Largura de cada coluna: textos ganham mais espaço que números.
  const pesos = r.colunas.map((c) => (c.tipo === "texto" ? (c.nome === "Produto" ? 3 : 2) : c.tipo === "data" ? 1.8 : 1.3));
  const soma = pesos.reduce((a, b) => a + b, 0);
  const xs: number[] = [];
  let x = 12;
  for (const p of pesos) {
    xs.push(x);
    x += (p / soma) * largura;
  }
  const larguras = pesos.map((p) => (p / soma) * largura - 2);
  let y = 16;
  doc.setFont("helvetica", "bold");
  doc.setFontSize(14);
  doc.text(r.titulo, 12, y);
  doc.setFont("helvetica", "normal");
  doc.setFontSize(9);
  doc.text(`${loja} · ${r.periodo} · ${r.resumo}`, 12, (y += 6));
  y += 8;
  const cabecalho = () => {
    doc.setFont("helvetica", "bold");
    doc.setFontSize(8);
    r.colunas.forEach((c, i) => doc.text(doc.splitTextToSize(c.nome, larguras[i])[0], xs[i], y));
    doc.setFont("helvetica", "normal");
    y += 2;
    doc.line(12, y, 285, y);
    y += 5;
  };
  cabecalho();
  for (const l of r.linhas) {
    if (y > 196) {
      doc.addPage();
      y = 16;
      cabecalho();
    }
    doc.setFontSize(8);
    l.forEach((c, i) => doc.text(doc.splitTextToSize(formatarCelula(c, r.colunas[i].tipo), larguras[i])[0] ?? "", xs[i], y));
    y += 5.5;
  }
  if (r.linhas.length === 0) doc.text("Nada no período.", 12, y);
  return doc.output("blob");
}
