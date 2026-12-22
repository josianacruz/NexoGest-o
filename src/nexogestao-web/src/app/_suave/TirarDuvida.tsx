"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import Folha from "./Folha";
import { useEmpresa } from "./EmpresaContext";
import { useTour } from "./TourGuiado";
import { SUAVE } from "./tokens";
import { AJUDA_DAS_TELAS } from "../../lib/ajuda";
import { rotuloNoMenu } from "../../lib/tour";
import { buscaDeDuvidasLigada, buscarDuvida, PERGUNTAS_DO_SALAO, respostasDaLoja, SUGESTOES_DO_SALAO, type RespostaDaDuvida } from "../../lib/buscaDeDuvidas";

// Botão "Tirar dúvida" do cabeçalho: a dona escreve a dúvida do jeito dela e o sistema procura no próprio manual
// (perguntas frequentes, tour e dicas do "?"), sem IA. A pergunta não sai do aparelho e não fica guardada.
export function BotaoTirarDuvida() {
  const { empresa } = useEmpresa();
  const { aberto: tourAberto } = useTour();
  const [aberta, setAberta] = useState(false);
  if (!empresa || !buscaDeDuvidasLigada(empresa.tipoNegocio)) return null;
  return (
    <>
      <button type="button" onClick={() => setAberta(true)} disabled={tourAberto} aria-label="Tirar dúvida" title="Tirar dúvida" className={`${SUAVE.botaoSecundario} min-h-11 min-w-11 !px-3 !py-2 text-sm font-semibold`}>
        <span aria-hidden="true">🔎</span>
        <span className="hidden sm:inline">Dúvida</span>
      </button>
      {aberta && <JanelaDeDuvida aoFechar={() => setAberta(false)} />}
    </>
  );
}

function JanelaDeDuvida({ aoFechar }: { aoFechar: () => void }) {
  const { empresa } = useEmpresa();
  const { passos } = useTour();
  const [texto, setTexto] = useState("");
  const tipo = empresa?.tipoNegocio ?? null;

  const respostas = useMemo(() => respostasDaLoja(passos, tipo, AJUDA_DAS_TELAS, rotuloNoMenu), [passos, tipo]);
  const achadas = useMemo(() => buscarDuvida(texto, respostas), [texto, respostas]);
  const sugestoes = useMemo(() => {
    const telas = new Set(respostas.map((r) => r.href));
    return PERGUNTAS_DO_SALAO.filter((f) => SUGESTOES_DO_SALAO.includes(f.id) && telas.has(f.href));
  }, [respostas]);

  const digitou = texto.trim().length > 0;

  return (
    <Folha titulo="Tirar dúvida" subtitulo="Escreva do seu jeito. A resposta vem do manual do sistema." aoFechar={aoFechar}>
      <label htmlFor="campo-duvida" className={SUAVE.rotulo}>
        Qual é a sua dúvida?
      </label>
      <input
        id="campo-duvida"
        type="search"
        autoFocus
        autoComplete="off"
        enterKeyHint="search"
        value={texto}
        onChange={(e) => setTexto(e.target.value)}
        placeholder="Ex.: como fecho a conta?"
        className={SUAVE.campo}
      />

      {!digitou && sugestoes.length > 0 && (
        <div className="mt-4">
          <p className={`mb-2 text-xs font-semibold ${SUAVE.textoFraco}`}>Perguntas mais comuns</p>
          <div className="flex flex-wrap gap-2">
            {sugestoes.map((s) => (
              <button key={s.id} type="button" className={SUAVE.chip} onClick={() => setTexto(s.pergunta)}>
                {s.pergunta}
              </button>
            ))}
          </div>
        </div>
      )}

      {digitou && (
        <div className="mt-4 space-y-3" aria-live="polite">
          {achadas.length === 0 ? (
            <p className={`rounded-2xl bg-slate-100 p-4 text-sm dark:bg-slate-700/60 ${SUAVE.textoSuave}`}>
              Não achei isso no manual. Tente com outras palavras, como o nome da tela ou do botão. Você também pode tocar em Tutorial, lá em cima, para ver o passo a passo.
            </p>
          ) : (
            achadas.map((r, i) => <CartaoDeResposta key={r.id} resposta={r} principal={i === 0} aoAbrir={aoFechar} />)
          )}
        </div>
      )}
    </Folha>
  );
}

function CartaoDeResposta({ resposta, principal, aoAbrir }: { resposta: RespostaDaDuvida; principal: boolean; aoAbrir: () => void }) {
  return (
    <article className={`rounded-2xl border p-4 ${principal ? "border-violet-300 bg-violet-50 dark:border-violet-300/40 dark:bg-violet-300/10" : "border-slate-200 dark:border-slate-700"}`}>
      {!principal && <p className={`mb-1 text-xs font-semibold ${SUAVE.textoFraco}`}>Talvez seja isto:</p>}
      <h3 className="font-bold leading-snug">{resposta.pergunta}</h3>
      <p className={`mt-1 text-[15px] leading-relaxed ${SUAVE.textoSuave}`}>{resposta.resposta}</p>
      <p className="mt-3 flex flex-wrap items-center gap-1 text-xs font-semibold text-violet-800 dark:text-violet-200" aria-label={`Caminho: ${resposta.caminho.join(", depois ")}`}>
        {resposta.caminho.map((c, i) => (
          <span key={`${c}-${i}`} className="flex items-center gap-1">
            {i > 0 && <span aria-hidden="true">›</span>}
            <span className="rounded-full bg-violet-100 px-2 py-1 dark:bg-violet-300/20">{c}</span>
          </span>
        ))}
      </p>
      <Link href={resposta.href} onClick={aoAbrir} className={`${principal ? SUAVE.botaoPrimario : SUAVE.botaoSecundario} mt-3 min-h-11 !py-2 text-sm`}>
        Ir para a tela
      </Link>
    </article>
  );
}
