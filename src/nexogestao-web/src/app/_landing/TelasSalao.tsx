// Telas ilustrativas do salão para a página inicial. Nomes, preços e horários são exemplos, não dados reais.

export function TelaAvaliacaoPorFoto() {
  const dicas = ["Perto da janela, com luz do dia", "Uma de frente e uma de costas", "Cabelo solto e seco"];
  return (
    <div className="flex flex-col gap-3">
      <span className="self-start rounded-full bg-amber-100 px-2.5 py-1 text-[11px] font-semibold text-amber-900 dark:bg-amber-400/20 dark:text-amber-100">
        Mechas · avaliação por foto
      </span>
      <p className="text-xs font-semibold text-slate-700 dark:text-slate-200">Mande fotos do seu cabelo</p>
      <ul className="flex flex-col gap-1">
        {dicas.map((d) => (
          <li key={d} className="flex items-start gap-1.5 text-[11px] text-slate-600 dark:text-slate-300">
            <span className="text-emerald-600 dark:text-emerald-400">✓</span>
            {d}
          </li>
        ))}
      </ul>
      <div className="grid grid-cols-2 gap-2">
        <div className="aspect-square rounded-xl bg-gradient-to-br from-amber-200 to-rose-200 dark:from-amber-300/30 dark:to-rose-300/30" />
        <div className="grid aspect-square place-items-center rounded-xl border-2 border-dashed border-slate-300 text-lg text-slate-400 dark:border-slate-600">
          +
        </div>
      </div>
      <div className="rounded-xl bg-violet-600 px-3 py-2.5 text-center text-xs font-semibold text-white">Enviar fotos</div>
    </div>
  );
}

export function TelaRespostaDaDona() {
  return (
    <div className="flex flex-col gap-3">
      <p className="text-xs font-semibold text-slate-700 dark:text-slate-200">Pedido de avaliação</p>
      <div className="flex items-center gap-2">
        <div className="h-10 w-10 shrink-0 rounded-xl bg-gradient-to-br from-amber-200 to-rose-200 dark:from-amber-300/30 dark:to-rose-300/30" />
        <div className="min-w-0">
          <p className="truncate text-xs font-semibold text-slate-700 dark:text-slate-200">Ana Paula · Mechas</p>
          <p className="text-[11px] text-slate-500 dark:text-slate-400">2 fotos</p>
        </div>
      </div>
      <div className="grid grid-cols-2 gap-2 text-[11px]">
        <div className="rounded-lg border border-slate-200 px-2 py-1.5 dark:border-slate-700">
          <p className="text-slate-500 dark:text-slate-400">Valor</p>
          <p className="font-bold text-slate-800 dark:text-slate-100">R$ 280,00</p>
        </div>
        <div className="rounded-lg border border-slate-200 px-2 py-1.5 dark:border-slate-700">
          <p className="text-slate-500 dark:text-slate-400">Duração</p>
          <p className="font-bold text-slate-800 dark:text-slate-100">3 horas</p>
        </div>
      </div>
      <div className="rounded-xl bg-emerald-500 px-3 py-2.5 text-center text-xs font-semibold text-white">Avisar no WhatsApp</div>
    </div>
  );
}

function Linha({ nome, preco }: { nome: string; preco: string }) {
  return (
    <div className="flex items-center justify-between gap-2 rounded-lg border border-slate-200 px-2.5 py-1.5 text-[11px] dark:border-slate-700">
      <span className="truncate font-semibold text-slate-700 dark:text-slate-200">{nome}</span>
      <span className="shrink-0 font-bold text-violet-700 dark:text-violet-300">{preco}</span>
    </div>
  );
}

export function TelaCardapioDoSalao() {
  const servicos = [
    { nome: "Escova", preco: "R$ 60,00" },
    { nome: "Corte feminino", preco: "R$ 80,00" },
  ];
  const comidas = [
    { nome: "Cappuccino", preco: "R$ 9,00" },
    { nome: "Pão de queijo", preco: "R$ 6,00" },
  ];
  return (
    <div className="flex flex-col gap-2">
      <p className="text-[10px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">Serviços</p>
      {servicos.map((s) => (
        <Linha key={s.nome} {...s} />
      ))}
      <p className="mt-1 text-[10px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">Comidas e bebidas</p>
      {comidas.map((s) => (
        <Linha key={s.nome} {...s} />
      ))}
    </div>
  );
}
