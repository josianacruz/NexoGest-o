// Cores da página inicial: as mesmas do sistema por dentro (tema Claro do visual suave, em _suave/tokens.ts).
// Fundo cinza bem claro, cartões brancos com cantos arredondados e sombra leve, texto escuro e detalhes em lilás claro.
import { SUAVE } from "../_suave/tokens";

export const BOTAO_PRINCIPAL = `${SUAVE.botaoPrimario} px-6`;
export const BOTAO_SECUNDARIO = `${SUAVE.botaoSecundario} border border-slate-200 bg-white px-6 dark:border-slate-600 dark:bg-slate-800`;
// Destaque em texto: cinza médio, como os textos de apoio do sistema (o lilás fica só nos fundos claros).
export const DESTAQUE = "text-slate-500 dark:text-slate-400";
// Selo/numeração em lilás claro.
export const SELO_LILAS = "bg-violet-100 text-violet-900 dark:bg-violet-300/20 dark:text-violet-50";
export const CARTAO = SUAVE.cartao;
