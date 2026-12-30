// Visual do cardápio (pedido pelo site), no estilo dos apps de delivery americanos: fundo branco, texto quase preto,
// cinzas neutros, cantos arredondados e uma cor de destaque só nos botões principais (a cor da loja).
// Mesmas chaves do estilo das outras páginas públicas, para trocar sem mexer no resto da tela.
const foco = "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-neutral-900";

export const FONTE_DO_CARDAPIO =
  'ui-sans-serif, system-ui, -apple-system, "SF Pro Text", "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif';

export const A = {
  titulo: "font-extrabold tracking-tight",
  cartao: "rounded-2xl border border-neutral-200 bg-white",
  selo: "inline-flex items-center rounded-full bg-neutral-100 px-3 py-1 text-xs font-semibold text-neutral-800",
  texto: "text-neutral-900",
  suave: "text-neutral-500",
  dourado: "text-neutral-900",
  botao: `inline-flex min-h-14 w-full items-center justify-center gap-2 rounded-full bg-neutral-100 px-6 text-base font-semibold text-neutral-900 transition active:scale-[0.99] hover:bg-neutral-200 disabled:cursor-not-allowed disabled:opacity-50 ${foco}`,
  botaoEscuro: `inline-flex min-h-14 w-full items-center justify-center gap-2 rounded-full bg-neutral-900 px-6 text-base font-bold text-white shadow-[0_8px_24px_-8px_rgba(0,0,0,0.35)] transition active:scale-[0.99] disabled:cursor-not-allowed disabled:opacity-50 ${foco}`,
  botaoContorno: `inline-flex min-h-14 w-full items-center justify-center gap-2 rounded-full border border-neutral-300 bg-white px-6 text-base font-semibold text-neutral-900 transition active:scale-[0.99] hover:bg-neutral-50 disabled:cursor-not-allowed disabled:opacity-50 ${foco}`,
  botaoVerde: `inline-flex min-h-14 w-full items-center justify-center gap-2 rounded-full bg-[#1F6B4A] px-6 text-base font-semibold text-white shadow-sm transition active:scale-[0.99] hover:bg-[#195a3e] ${foco}`,
  chip: `inline-flex min-h-11 shrink-0 flex-col items-center justify-center rounded-full border border-neutral-200 bg-white px-4 font-semibold text-neutral-900 transition hover:bg-neutral-50 ${foco}`,
  chipAtivo: `inline-flex min-h-11 shrink-0 flex-col items-center justify-center rounded-full border border-neutral-900 bg-neutral-900 px-4 font-semibold text-white transition ${foco}`,
  hora: `min-h-14 rounded-xl border border-neutral-200 bg-white text-lg font-semibold text-neutral-900 transition active:scale-[0.98] ${foco}`,
  campo: `h-12 w-full rounded-xl border border-neutral-300 bg-white px-4 text-base text-neutral-900 placeholder:text-neutral-400 focus:border-neutral-900 focus:outline-none focus:ring-2 focus:ring-neutral-900/10`,
  rotulo: "mb-1.5 block text-sm font-semibold text-neutral-900",
  erro: "rounded-xl bg-red-50 p-3 text-sm font-medium text-red-700",
  ok: "rounded-xl bg-emerald-50 p-3 text-sm font-medium text-emerald-800",
} as const;
