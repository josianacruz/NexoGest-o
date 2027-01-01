// Imprimir o pedido (cozinha, balcão ou para o motoboy levar): uma folha estreita, do tamanho da impressora térmica
// de 58/80 mm, que também sai em qualquer impressora comum. Abre numa janela nova e chama o imprimir do navegador.

export interface PedidoParaImprimir {
  loja: string;
  numero: number;
  quando: string | Date; // hora do pedido
  nomeCliente?: string | null;
  celular?: string | null;
  comoRecebe?: string | null; // "Entrega", "Retirar no balcão", "Mesa 4"...
  endereco?: string | null;
  itens: { nome: string; quantidade: number; subtotal: number }[];
  taxaEntrega?: number | null;
  desconto?: number | null; // desconto da comanda (fidelidade ou o que a loja deu), já tirado do total
  total: number;
  pagamento?: string | null; // "COBRAR R$ 45,00 no Pix"
  observacao?: string | null;
}

const reais = (v: number) => v.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

// Tudo o que vem do cliente passa por aqui: nome, endereço e observação nunca viram HTML.
export function escaparHtml(t: string): string {
  return t.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");
}

export function htmlDoPedido(p: PedidoParaImprimir): string {
  const e = (t: string | null | undefined) => escaparHtml((t ?? "").trim());
  const quando = new Date(p.quando);
  const hora = Number.isNaN(quando.getTime()) ? "" : quando.toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });
  const linhas = p.itens
    .map((i) => `<tr><td class="q">${i.quantidade}x</td><td>${e(i.nome)}</td><td class="v">${reais(i.subtotal)}</td></tr>`)
    .join("");
  const taxa = p.taxaEntrega && p.taxaEntrega > 0 ? `<tr><td></td><td>Taxa de entrega</td><td class="v">${reais(p.taxaEntrega)}</td></tr>` : "";
  const desconto = p.desconto && p.desconto > 0 ? `<tr><td></td><td>Desconto</td><td class="v">-${reais(p.desconto)}</td></tr>` : "";
  const campo = (rotulo: string, valor: string | null | undefined) => (valor?.trim() ? `<p><b>${rotulo}:</b> ${e(valor)}</p>` : "");
  return `<!DOCTYPE html><html lang="pt-BR"><head><meta charset="utf-8"><title>Pedido ${p.numero}</title>
<style>
@page { size: 80mm auto; margin: 4mm; }
* { box-sizing: border-box; }
body { font-family: ui-monospace, Menlo, Consolas, monospace; font-size: 13px; color: #000; width: 72mm; margin: 0 auto; }
h1 { font-size: 16px; text-align: center; margin: 0 0 2px; }
h2 { font-size: 22px; text-align: center; margin: 4px 0; }
p { margin: 2px 0; }
.c { text-align: center; }
hr { border: 0; border-top: 1px dashed #000; margin: 6px 0; }
table { width: 100%; border-collapse: collapse; }
td { vertical-align: top; padding: 2px 0; }
td.q { width: 2.6em; font-weight: bold; }
td.v { text-align: right; white-space: nowrap; padding-left: 6px; }
.total { font-size: 16px; font-weight: bold; display: flex; justify-content: space-between; }
.obs { border: 1px solid #000; padding: 4px; margin-top: 6px; font-weight: bold; }
</style></head><body>
<h1>${e(p.loja)}</h1>
<h2>Pedido nº ${p.numero}</h2>
<p class="c">${escaparHtml(hora)}</p>
<hr>
${campo("Cliente", p.nomeCliente)}${campo("Celular", p.celular)}${campo("Receber", p.comoRecebe)}${campo("Endereço", p.endereco)}
<hr>
<table>${linhas}${taxa}${desconto}</table>
<hr>
<div class="total"><span>TOTAL</span><span>${reais(p.total)}</span></div>
${p.pagamento?.trim() ? `<p class="c"><b>${e(p.pagamento)}</b></p>` : ""}
${p.observacao?.trim() ? `<div class="obs">Obs.: ${e(p.observacao)}</div>` : ""}
</body></html>`;
}

// Abre a folha e chama o imprimir. Devolve false se o navegador bloqueou a janela (aí a tela avisa).
export function imprimirPedido(p: PedidoParaImprimir): boolean {
  const janela = window.open("", "_blank", "width=420,height=640");
  if (!janela) return false;
  janela.document.open();
  janela.document.write(htmlDoPedido(p));
  janela.document.close();
  janela.focus();
  // Espera a página montar para a impressão não sair em branco.
  setTimeout(() => {
    janela.print();
  }, 250);
  return true;
}
