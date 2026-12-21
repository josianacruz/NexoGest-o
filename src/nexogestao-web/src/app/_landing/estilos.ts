// Cores da página inicial: fundo claro e neutro, igual ao sistema por dentro, com detalhes em verde menta.
// Botão principal escuro e arredondado, como os sites de sistemas americanos.
const foco = "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-500";

export const BOTAO_PRINCIPAL = `inline-flex items-center justify-center gap-2 rounded-full bg-slate-900 px-6 font-semibold text-white shadow-sm transition hover:bg-slate-700 dark:bg-white dark:text-slate-900 dark:hover:bg-slate-200 ${foco}`;
export const BOTAO_SECUNDARIO = `inline-flex items-center justify-center gap-2 rounded-full border border-slate-300 bg-white px-6 font-semibold text-slate-800 transition hover:bg-slate-50 dark:border-slate-600 dark:bg-slate-800 dark:text-slate-100 dark:hover:bg-slate-700 ${foco}`;
export const DESTAQUE = "text-emerald-700 dark:text-emerald-300";
