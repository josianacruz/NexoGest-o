"use client";

import { textoDaDiferenca, type DetalheDoCaixa } from "../../../lib/caixa";
import { SUAVE, brl } from "../tokens";

export const dataHora = (iso: string) =>
  new Date(iso).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo", day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });
const dia = (iso: string) => new Date(iso).toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo" });
// "21/12, 08:00 até 18:30" (ou com a data no fim quando fechou em outro dia).
export const periodo = (de: string, ate: string | null) => (ate ? `${dataHora(de)} até ${dia(de) === dia(ate) ? hora(ate) : dataHora(ate)}` : dataHora(de));
export const hora = (iso: string) => new Date(iso).toLocaleTimeString("pt-BR", { timeZone: "America/Sao_Paulo", hour: "2-digit", minute: "2-digit" });

const SELO_DIFERENCA = { ok: SUAVE.seloOk, sobra: SUAVE.seloInfo, falta: SUAVE.seloErro } as const;

export function SeloDiferenca({ diferenca }: { diferenca: number | null }) {
  const d = textoDaDiferenca(diferenca);
  return <span className={`${SUAVE.selo} ${SELO_DIFERENCA[d.tom]}`}>{d.texto}</span>;
}

function Linha({ rotulo, valor, forte, sinal }: { rotulo: string; valor: number; forte?: boolean; sinal?: "+" | "−" }) {
  return (
    <li className={`flex items-center justify-between gap-2 py-1.5 ${forte ? "font-bold" : ""}`}>
      <span className={forte ? "" : SUAVE.textoSuave}>{rotulo}</span>
      <span className="tabular-nums">
        {sinal ? `${sinal} ` : ""}
        {brl(valor)}
      </span>
    </li>
  );
}

// Resumo do caixa: o que entrou por forma de pagamento e a conta do dinheiro da gaveta.
export default function ResumoDoCaixa({ caixa }: { caixa: DetalheDoCaixa }) {
  const r = caixa.resumo;
  const dinheiroRecebido = r.recebidoPorForma.find((l) => l.forma === "Dinheiro")?.valor ?? 0;
  return (
    <div className="grid gap-3 sm:grid-cols-2">
      <section className={`${SUAVE.cartao} p-4`}>
        <h2 className="text-sm font-semibold">Recebido por forma de pagamento</h2>
        <ul className="mt-2 divide-y divide-slate-100 text-sm dark:divide-slate-700">
          {r.recebidoPorForma.map((l) => (
            <Linha key={l.forma} rotulo={l.forma} valor={l.valor} />
          ))}
          <Linha rotulo="Total recebido" valor={r.totalRecebido} forte />
        </ul>
        {r.fiadoLancado > 0 && (
          <p className={`mt-2 flex justify-between gap-2 rounded-xl bg-amber-50 px-3 py-2 text-sm text-amber-950 dark:bg-amber-400/10 dark:text-amber-50`}>
            <span>Fiado (ficou para receber)</span>
            <span className="font-semibold tabular-nums">{brl(r.fiadoLancado)}</span>
          </p>
        )}
        <p className={`mt-2 text-xs ${SUAVE.textoFraco}`}>
          {r.quantidadeVendas} {r.quantidadeVendas === 1 ? "venda" : "vendas"} somando {brl(r.totalVendas)}
          {(r.descontos ?? 0) > 0 && `, com ${brl(r.descontos ?? 0)} de desconto dado`}
        </p>
      </section>
      <section className={`${SUAVE.cartao} p-4`}>
        <h2 className="text-sm font-semibold">Dinheiro na gaveta</h2>
        <ul className="mt-2 divide-y divide-slate-100 text-sm dark:divide-slate-700">
          <Linha rotulo="Troco da abertura" valor={caixa.valorAbertura} />
          <Linha rotulo="Vendas em dinheiro" valor={dinheiroRecebido} sinal="+" />
          <Linha rotulo="Dinheiro que pus (sem ser venda)" valor={r.suprimentos} sinal="+" />
          <Linha rotulo="Dinheiro que tirei" valor={r.sangrias} sinal="−" />
          <Linha rotulo={caixa.aberto ? "Deve ter agora" : "Devia ter"} valor={caixa.dinheiroEsperado} forte />
          {caixa.valorContado !== null && <Linha rotulo="Contado ao fechar" valor={caixa.valorContado} forte />}
        </ul>
        {caixa.valorContado !== null && (
          <p className="mt-2">
            <SeloDiferenca diferenca={caixa.diferenca} />
          </p>
        )}
      </section>
    </div>
  );
}

// Listas de entradas/retiradas e de vendas que entraram neste caixa.
export function ListasDoCaixa({ caixa }: { caixa: DetalheDoCaixa }) {
  return (
    <div className="grid gap-3 sm:grid-cols-2">
      <section className={`${SUAVE.cartao} p-4`}>
        <h2 className="text-sm font-semibold">Dinheiro que pus e tirei</h2>
        {caixa.movimentos.length === 0 ? (
          <p className={`mt-2 text-sm ${SUAVE.textoFraco}`}>Nenhuma ainda.</p>
        ) : (
          <ul className="mt-2 divide-y divide-slate-100 text-sm dark:divide-slate-700">
            {caixa.movimentos.map((m) => (
              <li key={m.id} className="flex items-center justify-between gap-2 py-2">
                <span className="min-w-0">
                  <span className="block truncate font-medium">{m.descricao}</span>
                  <span className={`text-xs ${SUAVE.textoFraco}`}>
                    {hora(m.data)} · {m.tipo === "Sangria" ? "Tirei" : "Pus"}
                  </span>
                </span>
                <span className={`shrink-0 font-semibold tabular-nums ${m.tipo === "Sangria" ? "text-rose-700 dark:text-rose-300" : "text-emerald-700 dark:text-emerald-300"}`}>
                  {m.tipo === "Sangria" ? "− " : "+ "}
                  {brl(m.valor)}
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>
      {caixa.vendas && (
        <section className={`${SUAVE.cartao} p-4`}>
          <h2 className="text-sm font-semibold">Vendas deste caixa</h2>
          {caixa.vendas.length === 0 ? (
            <p className={`mt-2 text-sm ${SUAVE.textoFraco}`}>Nenhuma venda ainda.</p>
          ) : (
            <ul className="mt-2 divide-y divide-slate-100 text-sm dark:divide-slate-700">
              {caixa.vendas.map((v) => (
                <li key={v.id} className="flex items-center justify-between gap-2 py-2">
                  <span className="min-w-0">
                    <span className="block truncate font-medium">{v.servicoNome ?? v.clienteNome ?? `Venda nº ${v.id}`}</span>
                    <span className={`text-xs ${SUAVE.textoFraco}`}>
                      {hora(v.data)} · {v.formaPagamento === "PIX" ? "Pix" : v.formaPagamento}
                    </span>
                  </span>
                  <span className="shrink-0 font-semibold tabular-nums">{brl(v.total)}</span>
                </li>
              ))}
            </ul>
          )}
        </section>
      )}
    </div>
  );
}
