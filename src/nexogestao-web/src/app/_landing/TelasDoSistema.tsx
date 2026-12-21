// Telas do sistema para a página inicial, montadas com as mesmas cores, cartões e selos das telas de verdade
// (tokens do visual suave). Os dados são de EXEMPLO: nenhum nome ou valor de cliente real.
import { SUAVE } from "../_suave/tokens";
import type { TelaDoSistema } from "../../lib/landing";

const MENU: { icone: string; rotulo: string; tela?: TelaDoSistema }[] = [
  { icone: "🏠", rotulo: "Início" },
  { icone: "💰", rotulo: "Vendas", tela: "caixa" },
  { icone: "🧾", rotulo: "Comandas", tela: "comandas" },
  { icone: "📅", rotulo: "Agenda", tela: "agenda" },
  { icone: "👥", rotulo: "Clientes" },
  { icone: "💳", rotulo: "Cobranças", tela: "cobrancas" },
  { icone: "📊", rotulo: "Relatórios", tela: "relatorios" },
];

// Janela de navegador com o menu lateral do sistema e a tela escolhida no meio.
export function JanelaDoSistema({ tela, className = "" }: { tela: TelaDoSistema; className?: string }) {
  return (
    <div className={`overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl shadow-slate-900/10 dark:border-slate-700 dark:bg-slate-900 ${className}`}>
      <div className="flex items-center gap-1.5 border-b border-slate-200 bg-slate-50 px-4 py-2.5 dark:border-slate-700 dark:bg-slate-800">
        <span className="h-2.5 w-2.5 rounded-full bg-slate-300 dark:bg-slate-600" />
        <span className="h-2.5 w-2.5 rounded-full bg-slate-300 dark:bg-slate-600" />
        <span className="h-2.5 w-2.5 rounded-full bg-slate-300 dark:bg-slate-600" />
        <span className="ml-3 hidden h-5 flex-1 rounded-md bg-white text-[10px] leading-5 text-slate-400 sm:block dark:bg-slate-900">
          <span className="px-2">nexogestao-app.vercel.app</span>
        </span>
      </div>
      <div className={`flex ${SUAVE.pagina}`}>
        <aside className={`hidden w-40 shrink-0 p-2 md:block ${SUAVE.lateral}`} aria-hidden="true">
          <p className="px-2 pb-2 pt-1 text-xs font-bold">Sua empresa</p>
          <ul className="space-y-0.5">
            {MENU.map((m) => (
              <li
                key={m.rotulo}
                className={`flex items-center gap-2 rounded-xl px-2 py-1.5 text-[11px] ${
                  m.tela === tela ? "bg-violet-100 font-semibold text-violet-900 dark:bg-violet-300/20 dark:text-violet-50" : "text-slate-600 dark:text-slate-300"
                }`}
              >
                <span>{m.icone}</span>
                {m.rotulo}
              </li>
            ))}
          </ul>
        </aside>
        <div className="min-w-0 flex-1 p-3 sm:p-4">
          <ConteudoDaTela tela={tela} />
        </div>
      </div>
    </div>
  );
}

function ConteudoDaTela({ tela }: { tela: TelaDoSistema }) {
  switch (tela) {
    case "caixa":
      return <TelaCaixa />;
    case "comandas":
      return <TelaComandas />;
    case "agenda":
      return <TelaAgendaDoDia />;
    case "cobrancas":
      return <TelaCobrancas />;
    case "relatorios":
      return <TelaRelatoriosDoMes />;
  }
}

function Titulo({ children }: { children: React.ReactNode }) {
  return <p className="mb-3 text-base font-bold tracking-tight">{children}</p>;
}

function Linha({ esquerda, direita, sub }: { esquerda: string; direita: string; sub?: string }) {
  return (
    <div className="flex items-center justify-between gap-2 border-b border-slate-100 py-1.5 text-[11px] last:border-0 dark:border-slate-700">
      <div className="min-w-0">
        <p className="truncate font-semibold">{esquerda}</p>
        {sub && <p className={`truncate ${SUAVE.textoFraco}`}>{sub}</p>}
      </div>
      <span className="shrink-0 font-bold">{direita}</span>
    </div>
  );
}

function TelaCaixa() {
  const formas = ["PIX", "Dinheiro", "Crédito", "Débito", "Fiado"];
  return (
    <div>
      <Titulo>Nova venda</Titulo>
      <div className={`${SUAVE.cartao} p-3`}>
        <Linha esquerda="X-salada" sub="2 × R$ 18,00" direita="R$ 36,00" />
        <Linha esquerda="Refrigerante lata" sub="2 × R$ 6,00" direita="R$ 12,00" />
        <Linha esquerda="Batata frita média" sub="1 × R$ 15,00" direita="R$ 15,00" />
        <div className="mt-2 flex items-center justify-between text-xs">
          <span className={SUAVE.textoSuave}>Total da venda</span>
          <span className="text-base font-bold">R$ 63,00</span>
        </div>
      </div>
      <p className={`mb-1.5 mt-3 text-[11px] font-semibold ${SUAVE.textoSuave}`}>Forma de pagamento</p>
      <div className="flex flex-wrap gap-1.5">
        {formas.map((f) => (
          <span
            key={f}
            className={`rounded-full border px-2.5 py-1 text-[11px] font-semibold ${
              f === "PIX"
                ? "border-violet-300 bg-violet-200 text-violet-950 dark:border-violet-300/40 dark:bg-violet-300/30 dark:text-violet-50"
                : "border-slate-200 bg-white text-slate-600 dark:border-slate-600 dark:bg-slate-800 dark:text-slate-300"
            }`}
          >
            {f}
          </span>
        ))}
      </div>
      <div className="mt-3 rounded-2xl bg-violet-200 py-2 text-center text-xs font-semibold text-violet-950 dark:bg-violet-300/25 dark:text-violet-50">
        Registrar venda
      </div>
    </div>
  );
}

function TelaComandas() {
  const comandas = [
    { nome: "Carlos", itens: "3 itens", total: "R$ 74,50" },
    { nome: "Juliana", itens: "2 itens", total: "R$ 31,00" },
    { nome: "Rafael", itens: "5 itens", total: "R$ 128,00" },
  ];
  return (
    <div>
      <Titulo>Comandas abertas</Titulo>
      <div className="grid gap-2 sm:grid-cols-3">
        {comandas.map((c) => (
          <div key={c.nome} className={`${SUAVE.cartao} p-3`}>
            <span className={`${SUAVE.selo} ${SUAVE.seloInfo} text-[10px]`}>Aberta</span>
            <p className="mt-2 truncate text-xs font-semibold">{c.nome}</p>
            <p className={`text-[11px] ${SUAVE.textoFraco}`}>{c.itens}</p>
            <p className="mt-1 text-sm font-bold">{c.total}</p>
            <div className="mt-2 rounded-xl bg-emerald-100 py-1 text-center text-[11px] font-semibold text-emerald-900 dark:bg-emerald-400/20 dark:text-emerald-100">
              Fechar conta
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

function TelaAgendaDoDia() {
  const horarios = [
    { hora: "09:00", nome: "Fernanda", servico: "Escova", selo: SUAVE.seloOk, status: "Confirmado" },
    { hora: "10:30", nome: "Paulo", servico: "Corte masculino", selo: SUAVE.seloInfo, status: "Agendado" },
    { hora: "14:00", nome: "Luciana", servico: "Manicure e pedicure", selo: SUAVE.seloOk, status: "Confirmado" },
  ];
  return (
    <div>
      <div className="mb-3 flex items-center justify-between">
        <p className="text-base font-bold tracking-tight">Agenda de hoje</p>
        <span className={`${SUAVE.selo} ${SUAVE.seloNeutro} text-[10px]`}>Link de agendamento ativo</span>
      </div>
      <div className="grid gap-2">
        {horarios.map((h) => (
          <div key={h.hora} className={`${SUAVE.cartao} flex items-center gap-3 p-2.5`}>
            <span className="w-10 shrink-0 text-xs font-bold">{h.hora}</span>
            <div className="min-w-0 flex-1">
              <p className="truncate text-xs font-semibold">{h.nome}</p>
              <p className={`truncate text-[11px] ${SUAVE.textoFraco}`}>{h.servico}</p>
            </div>
            <span className={`${SUAVE.selo} ${h.selo} text-[10px]`}>{h.status}</span>
          </div>
        ))}
      </div>
    </div>
  );
}

function TelaCobrancas() {
  return (
    <div>
      <Titulo>Cobranças</Titulo>
      <div className="mb-3 grid grid-cols-3 gap-2">
        {[
          ["A receber", "R$ 420,00", SUAVE.seloInfo],
          ["Vence hoje", "R$ 85,00", SUAVE.seloAviso],
          ["Vencidas", "R$ 60,00", SUAVE.seloErro],
        ].map(([rotulo, valor, selo]) => (
          <div key={rotulo} className={`${SUAVE.cartao} p-2`}>
            <span className={`${SUAVE.selo} ${selo} text-[10px]`}>{rotulo}</span>
            <p className="mt-1.5 text-xs font-bold">{valor}</p>
          </div>
        ))}
      </div>
      <div className={`${SUAVE.cartao} p-3`}>
        <Linha esquerda="Roberta" sub="Vence hoje" direita="R$ 85,00" />
        <Linha esquerda="Marcos" sub="Venceu há 3 dias" direita="R$ 60,00" />
      </div>
      <div className="mt-3 rounded-2xl bg-emerald-100 py-2 text-center text-xs font-semibold text-emerald-900 dark:bg-emerald-400/20 dark:text-emerald-100">
        Cobrar no WhatsApp
      </div>
    </div>
  );
}

function TelaRelatoriosDoMes() {
  const formas = [
    { nome: "PIX", parte: 55, valor: "R$ 2.640" },
    { nome: "Dinheiro", parte: 20, valor: "R$ 960" },
    { nome: "Cartão", parte: 25, valor: "R$ 1.200" },
  ];
  return (
    <div>
      <div className="mb-3 flex items-center justify-between">
        <p className="text-base font-bold tracking-tight">📊 Relatórios</p>
        <span className={`${SUAVE.selo} ${SUAVE.seloNeutro} text-[10px]`}>Este mês</span>
      </div>
      <div className="mb-3 grid grid-cols-2 gap-2">
        <div className={`${SUAVE.cartao} p-2.5`}>
          <p className={`text-[10px] ${SUAVE.textoFraco}`}>Total recebido</p>
          <p className="text-base font-bold">R$ 4.800</p>
        </div>
        <div className={`${SUAVE.cartao} p-2.5`}>
          <p className={`text-[10px] ${SUAVE.textoFraco}`}>Valor médio</p>
          <p className="text-base font-bold">R$ 48,00</p>
        </div>
      </div>
      <div className={`${SUAVE.cartao} p-3`}>
        <p className="mb-2 text-[11px] font-semibold">Como recebi meu dinheiro?</p>
        <div className="grid gap-2">
          {formas.map((f) => (
            <div key={f.nome} className="text-[11px]">
              <div className="mb-0.5 flex justify-between">
                <span>{f.nome}</span>
                <span className="font-semibold">{f.valor}</span>
              </div>
              <div className="h-2 rounded-full bg-slate-100 dark:bg-slate-700">
                <div className="h-2 rounded-full bg-emerald-300 dark:bg-emerald-400/60" style={{ width: `${f.parte}%` }} />
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
