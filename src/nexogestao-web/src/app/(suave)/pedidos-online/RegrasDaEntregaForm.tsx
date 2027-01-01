"use client";

import { inputStyle, labelStyle, botaoTexto } from "../../_components/ui";

import { DIAS, type FormDaEntrega } from "../../../lib/regrasDaEntrega";

export default function RegrasDaEntregaForm({ f, mudar, entrega }: { f: FormDaEntrega; mudar: (f: FormDaEntrega) => void; entrega: boolean }) {
  const set = (parte: Partial<FormDaEntrega>) => mudar({ ...f, ...parte });
  const temLista = f.bairros.some((b) => b.bairro.trim());

  return (
    <>
      {entrega && (
        <section className="rounded-2xl border border-black/10 dark:border-white/10 p-4 space-y-3">
          <h2 className="font-semibold">Entrega</h2>
          <div className="flex flex-col gap-1">
            <label className={labelStyle} htmlFor="pedido-minimo">Pedido mínimo para entrega (R$)</label>
            <input id="pedido-minimo" value={f.pedidoMinimo} onChange={(e) => set({ pedidoMinimo: e.target.value })} inputMode="decimal" placeholder="Ex.: 30,00 (vazio = sem mínimo)" className={inputStyle} />
          </div>

          <div className="flex flex-col gap-1">
            <span className={labelStyle}>Tempo da entrega (minutos)</span>
            <div className="flex items-center gap-2">
              <input aria-label="Tempo da entrega: de" value={f.tempoMin} onChange={(e) => set({ tempoMin: e.target.value.replace(/\D/g, "").slice(0, 3) })} inputMode="numeric" placeholder="30" className={`${inputStyle} w-24`} />
              <span className="text-sm">a</span>
              <input aria-label="Tempo da entrega: até" value={f.tempoMax} onChange={(e) => set({ tempoMax: e.target.value.replace(/\D/g, "").slice(0, 3) })} inputMode="numeric" placeholder="45" className={`${inputStyle} w-24`} />
              <span className="text-sm">min</span>
            </div>
            <p className="text-xs text-black/60 dark:text-white/60">O cliente vê no pedido a hora que deve chegar, sem precisar chamar no WhatsApp. Vazio = não mostra.</p>
          </div>

          <div className="space-y-2">
            <p className={labelStyle}>Taxa por bairro</p>
            <p className="text-xs text-black/60 dark:text-white/60">O cliente escolhe o bairro e a taxa entra sozinha no total. Sem bairros, vale uma taxa só para todos.</p>
            {f.bairros.map((b, i) => (
              <div key={i} className="flex items-center gap-2">
                <input
                  aria-label={`Bairro ${i + 1}`}
                  value={b.bairro}
                  maxLength={60}
                  placeholder="Bairro"
                  onChange={(e) => set({ bairros: f.bairros.map((x, j) => (j === i ? { ...x, bairro: e.target.value } : x)) })}
                  className={`${inputStyle} min-w-0 flex-1`}
                />
                <input
                  aria-label={`Taxa do bairro ${i + 1}`}
                  value={b.taxa}
                  inputMode="decimal"
                  placeholder="R$ 0,00"
                  onChange={(e) => set({ bairros: f.bairros.map((x, j) => (j === i ? { ...x, taxa: e.target.value } : x)) })}
                  className={`${inputStyle} w-24`}
                />
                <button type="button" className={botaoTexto} aria-label={`Tirar o bairro ${b.bairro || i + 1}`} onClick={() => set({ bairros: f.bairros.filter((_, j) => j !== i) })}>
                  Tirar
                </button>
              </div>
            ))}
            <button type="button" className={botaoTexto} onClick={() => set({ bairros: [...f.bairros, { bairro: "", taxa: "" }] })}>
              + Adicionar bairro
            </button>
            {temLista ? (
              <div className="space-y-2 text-sm">
                <label className="flex items-center gap-2">
                  <input type="checkbox" checked={f.entregaOutros} onChange={(e) => set({ entregaOutros: e.target.checked })} /> Entrego em outros bairros também
                </label>
                {f.entregaOutros && (
                  <input aria-label="Taxa dos outros bairros" value={f.taxaOutros} onChange={(e) => set({ taxaOutros: e.target.value })} inputMode="decimal" placeholder="Taxa dos outros bairros, ex.: 10,00" className={inputStyle} />
                )}
              </div>
            ) : (
              <div className="flex flex-col gap-1">
                <label className={labelStyle} htmlFor="taxa-unica">Taxa de entrega para todos (R$)</label>
                <input id="taxa-unica" value={f.taxaOutros} onChange={(e) => set({ taxaOutros: e.target.value })} inputMode="decimal" placeholder="Ex.: 5,00 (vazio = sem taxa)" className={inputStyle} />
              </div>
            )}
          </div>
        </section>
      )}

      <section className="rounded-2xl border border-black/10 dark:border-white/10 p-4 space-y-3">
        <h2 className="font-semibold">Horário de funcionamento</h2>
        <label className="flex items-center gap-2 text-sm font-medium">
          <input type="checkbox" checked={f.usarHorario} onChange={(e) => set({ usarHorario: e.target.checked })} /> Só receber pedidos no horário da loja
        </label>
        <p className="text-xs text-black/60 dark:text-white/60">Fora do horário, o cardápio mostra “Fechado agora” e quando abre. Para passar da meia-noite, ponha o fechar menor que o abrir (ex.: 18:00 às 02:00).</p>
        {f.usarHorario && (
          <div className="space-y-2">
            {f.dias.map((d, dia) => (
              <div key={dia} className="flex flex-wrap items-center gap-2 text-sm">
                <label className="flex w-28 items-center gap-2">
                  <input type="checkbox" checked={d.aberto} onChange={(e) => set({ dias: f.dias.map((x, j) => (j === dia ? { ...x, aberto: e.target.checked } : x)) })} /> {DIAS[dia]}
                </label>
                {d.aberto ? (
                  <>
                    <input type="time" aria-label={`${DIAS[dia]}: abre`} value={d.abre} onChange={(e) => set({ dias: f.dias.map((x, j) => (j === dia ? { ...x, abre: e.target.value } : x)) })} className={inputStyle} />
                    <span>às</span>
                    <input type="time" aria-label={`${DIAS[dia]}: fecha`} value={d.fecha} onChange={(e) => set({ dias: f.dias.map((x, j) => (j === dia ? { ...x, fecha: e.target.value } : x)) })} className={inputStyle} />
                  </>
                ) : (
                  <span className="text-black/50 dark:text-white/50">Fechado</span>
                )}
              </div>
            ))}
          </div>
        )}
      </section>

      <section className="rounded-2xl border border-black/10 dark:border-white/10 p-4 space-y-2">
        <label className="flex items-start gap-2 text-sm font-medium">
          <input type="checkbox" className="mt-0.5" checked={f.confirmarIdade} onChange={(e) => set({ confirmarIdade: e.target.checked })} />
          <span>Pedir para o cliente confirmar que tem 18 anos ou mais (bebida alcoólica)</span>
        </label>
        <p className="text-xs text-black/60 dark:text-white/60">Antes de mandar o pedido, o cliente marca “Tenho 18 anos ou mais”. Na entrega, o motoboy pode pedir um documento.</p>
      </section>
    </>
  );
}
