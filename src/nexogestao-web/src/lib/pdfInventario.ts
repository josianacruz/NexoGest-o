// PDF das duas folhas do inventário mensal do Depósito, feito no navegador (a biblioteca só carrega ao baixar).
// Folha de contagem: só produto, unidade e o espaço em branco (sem saldo nem valores).
// Relatório gerencial: sistema, contagem, diferença, valor e justificativa, com quem fez cada passo.

export interface LinhaDaFolha {
  produto: string;
  unidade: string;
}

export interface LinhaDoRelatorio {
  produto: string;
  unidade: string;
  saldoSistema: number;
  contagem: number | null;
  diferenca: number | null;
  valor: number | null;
  justificativa: string | null;
}

const numero = (v: number | null | undefined) => (v === null || v === undefined ? "-" : (Math.round(v * 100) / 100).toLocaleString("pt-BR"));
const reais = (v: number | null | undefined) => (v === null || v === undefined ? "-" : v.toLocaleString("pt-BR", { style: "currency", currency: "BRL" }));

async function novoPdf(titulo: string, subtitulo: string) {
  const { jsPDF } = await import("jspdf");
  const doc = new jsPDF({ unit: "mm", format: "a4", orientation: "portrait" });
  doc.setProperties({ title: titulo });
  doc.setFont("helvetica", "bold");
  doc.setFontSize(14);
  doc.text(titulo, 15, 18);
  doc.setFont("helvetica", "normal");
  doc.setFontSize(9);
  doc.text(subtitulo, 15, 24);
  return doc;
}

export async function gerarFolhaDeContagem(loja: string, referencia: string, linhas: LinhaDaFolha[]): Promise<Blob> {
  const doc = await novoPdf(`Folha de contagem — ${referencia}`, `${loja} · Conte o que tem na prateleira e escreva no espaço.`);
  let y = 34;
  const cabecalho = () => {
    doc.setFont("helvetica", "bold");
    doc.setFontSize(10);
    doc.text("Produto", 15, y);
    doc.text("Unidade", 135, y);
    doc.text("Contagem", 160, y);
    doc.setFont("helvetica", "normal");
    y += 3;
    doc.line(15, y, 195, y);
    y += 6;
  };
  cabecalho();
  for (const l of linhas) {
    if (y > 280) {
      doc.addPage();
      y = 18;
      cabecalho();
    }
    doc.setFontSize(10);
    doc.text(doc.splitTextToSize(l.produto, 115)[0], 15, y);
    doc.text(l.unidade, 135, y);
    doc.line(160, y + 1, 195, y + 1);
    y += 9;
  }
  y += 6;
  if (y > 270) {
    doc.addPage();
    y = 20;
  }
  doc.setFontSize(9);
  doc.text("Contado por: ______________________________   Data: ____/____/______", 15, y);
  return doc.output("blob");
}

export async function gerarRelatorioDoInventario(loja: string, referencia: string, passos: string, linhas: LinhaDoRelatorio[], faltas: number, sobras: number): Promise<Blob> {
  const doc = await novoPdf(`Inventário ${referencia} — relatório gerencial`, `${loja} · ${passos}`);
  let y = 34;
  const colunas: [string, number][] = [["Produto", 15], ["Un", 78], ["Sistema", 90], ["Contado", 110], ["Diferença", 130], ["Valor", 152], ["Justificativa", 172]];
  const cabecalho = () => {
    doc.setFont("helvetica", "bold");
    doc.setFontSize(8);
    for (const [t, x] of colunas) doc.text(t, x, y);
    doc.setFont("helvetica", "normal");
    y += 2;
    doc.line(15, y, 200, y);
    y += 5;
  };
  cabecalho();
  for (const l of linhas) {
    if (y > 280) {
      doc.addPage();
      y = 18;
      cabecalho();
    }
    doc.setFontSize(8);
    doc.text(doc.splitTextToSize(l.produto, 60)[0], 15, y);
    doc.text(l.unidade, 78, y);
    doc.text(numero(l.saldoSistema), 90, y);
    doc.text(numero(l.contagem), 110, y);
    doc.text(l.diferenca ? `${l.diferenca > 0 ? "+" : ""}${numero(l.diferenca)}` : "0", 130, y);
    doc.text(reais(l.valor), 152, y);
    doc.text(doc.splitTextToSize(l.justificativa ?? "", 28)[0] ?? "", 172, y);
    y += 6;
  }
  y += 4;
  doc.setFontSize(9);
  doc.text(`Faltas: ${reais(faltas)}   Sobras: ${reais(sobras)}   Resultado: ${reais(faltas + sobras)}`, 15, y);
  return doc.output("blob");
}
