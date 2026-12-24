"use client";

import { createContext, useCallback, useContext, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { usePathname } from "next/navigation";
import { dicasDaTela, posicaoDoBalao } from "../../lib/ajuda";
import { useTour } from "./TourGuiado";
import { SUAVE } from "./tokens";

// Botão "?" de ajuda: mostra balões que apontam para os botões e campos da tela (ou da janela) aberta.
// O "?" do cabeçalho mostra as dicas da tela; o "?" de uma janela mostra só as de dentro dela.
// Se a tela não tem dicas marcadas, mostra um balão com o resumo da tela (o mesmo texto do tour).

interface Dica {
  el: HTMLElement | null; // null = balão no meio da tela, sem apontar
  titulo: string;
  texto: string;
}

interface ContextoAjuda {
  aberta: boolean;
  abrirAjuda: (dentroDe?: HTMLElement | null) => void;
  temDicasEm: (dentroDe: HTMLElement) => boolean;
}

const Ctx = createContext<ContextoAjuda | null>(null);

export function useAjuda() {
  return useContext(Ctx);
}

const JANELA = '[role="dialog"][aria-modal="true"]';

function visivel(el: HTMLElement) {
  const r = el.getBoundingClientRect();
  return r.width > 0 && r.height > 0;
}

export function AjudaProvider({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const { passos, aberto: tourAberto } = useTour();
  const [dicas, setDicas] = useState<Dica[] | null>(null);
  const [indice, setIndice] = useState(0);

  // Elementos da tela que têm dica. dentroDe = janela aberta; sem ela, só o que está fora de janelas.
  const acharDicas = useCallback(
    (dentroDe?: HTMLElement | null): Dica[] => {
      const lista: Dica[] = [];
      for (const d of dicasDaTela(pathname)) {
        const candidatos = Array.from((dentroDe ?? document).querySelectorAll<HTMLElement>(`[data-ajuda="${d.alvo}"]`));
        const el = candidatos.find((c) => visivel(c) && (dentroDe ? true : !c.closest(JANELA)));
        if (el) lista.push({ el, titulo: d.titulo, texto: d.texto });
      }
      return lista;
    },
    [pathname]
  );

  const abrirAjuda = useCallback(
    (dentroDe?: HTMLElement | null) => {
      let lista = acharDicas(dentroDe);
      if (lista.length === 0) {
        const passo = passos.find((p) => p.href === pathname && p.id !== "fim");
        lista = [{ el: null, titulo: passo?.titulo ?? "Ajuda", texto: passo ? passo.texto : "Esta tela ainda não tem dicas. Toque em Tutorial, lá em cima, para ver o passo a passo do sistema." }];
      }
      setIndice(0);
      setDicas(lista);
    },
    [acharDicas, passos, pathname]
  );

  const temDicasEm = useCallback((dentroDe: HTMLElement) => acharDicas(dentroDe).length > 0, [acharDicas]);

  // Trocou de tela: fecha a ajuda.
  const [caminho, setCaminho] = useState(pathname);
  if (caminho !== pathname) {
    setCaminho(pathname);
    setDicas(null);
  }

  const valor = useMemo(() => ({ aberta: !!dicas, abrirAjuda, temDicasEm }), [dicas, abrirAjuda, temDicasEm]);
  const dica = dicas && !tourAberto ? dicas[Math.min(indice, dicas.length - 1)] : null;

  return (
    <Ctx.Provider value={valor}>
      {children}
      {dica && dicas && <Balao dica={dica} indice={Math.min(indice, dicas.length - 1)} total={dicas.length} aoMudar={setIndice} aoFechar={() => setDicas(null)} />}
    </Ctx.Provider>
  );
}

function Balao({ dica, indice, total, aoMudar, aoFechar }: { dica: Dica; indice: number; total: number; aoMudar: (i: number) => void; aoFechar: () => void }) {
  const balaoRef = useRef<HTMLDivElement>(null);
  const tituloRef = useRef<HTMLHeadingElement>(null);
  const [rect, setRect] = useState<DOMRect | null>(null);
  const [tam, setTam] = useState({ largura: 320, altura: 180 });
  const ultimo = indice === total - 1;

  // Leva o elemento para o meio da tela e acompanha rolagem e giro do celular.
  useEffect(() => {
    const el = dica.el;
    if (!el) return;
    el.scrollIntoView({ block: "center", behavior: "smooth" });
    let quadro = 0;
    const medir = () => {
      cancelAnimationFrame(quadro);
      quadro = requestAnimationFrame(() => setRect(el.getBoundingClientRect()));
    };
    medir();
    const t = window.setTimeout(medir, 350); // depois da rolagem suave
    window.addEventListener("scroll", medir, true);
    window.addEventListener("resize", medir);
    return () => {
      cancelAnimationFrame(quadro);
      window.clearTimeout(t);
      window.removeEventListener("scroll", medir, true);
      window.removeEventListener("resize", medir);
    };
  }, [dica.el]);

  useLayoutEffect(() => {
    const b = balaoRef.current;
    if (b) setTam({ largura: b.offsetWidth, altura: b.offsetHeight });
  }, [dica.titulo, dica.texto]);

  useEffect(() => {
    tituloRef.current?.focus();
  }, [indice]);

  useEffect(() => {
    const tecla = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.stopPropagation();
        aoFechar();
      }
    };
    window.addEventListener("keydown", tecla, true); // antes do Esc da janela de baixo
    return () => window.removeEventListener("keydown", tecla, true);
  }, [aoFechar]);

  const tela = typeof window === "undefined" ? { largura: 400, altura: 800 } : { largura: window.innerWidth, altura: window.innerHeight };
  const pos = dica.el && rect ? posicaoDoBalao(rect, tela, tam) : null;
  const folga = 6;

  return (
    <div className="fixed inset-0 z-[70]" onMouseDown={(e) => e.target === e.currentTarget && aoFechar()}>
      {/* Escurece tudo menos o elemento da dica (sem elemento, escurece a tela inteira). */}
      {pos && rect ? (
        <div
          aria-hidden="true"
          className="pointer-events-none fixed rounded-2xl ring-4 ring-violet-400 transition-all duration-200"
          style={{ top: rect.top - folga, left: rect.left - folga, width: rect.width + folga * 2, height: rect.height + folga * 2, boxShadow: "0 0 0 9999px rgba(15, 23, 42, 0.5)" }}
        />
      ) : (
        <div aria-hidden="true" className="pointer-events-none fixed inset-0 bg-slate-900/50" />
      )}

      <div
        ref={balaoRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="titulo-da-ajuda"
        className="fixed w-[min(92vw,340px)] rounded-3xl border-2 border-violet-300 bg-white p-5 text-slate-800 shadow-2xl dark:border-violet-300/40 dark:bg-slate-800 dark:text-slate-100"
        style={pos ? { top: pos.top, left: pos.left } : { top: "50%", left: "50%", transform: "translate(-50%, -50%)" }}
      >
        {pos && (
          <span
            aria-hidden="true"
            className={`absolute h-4 w-4 rotate-45 border-violet-300 bg-white dark:border-violet-300/40 dark:bg-slate-800 ${pos.embaixo ? "-top-2.5 border-l-2 border-t-2" : "-bottom-2.5 border-b-2 border-r-2"}`}
            style={{ left: pos.seta - 8 }}
          />
        )}
        <div className="flex items-start justify-between gap-2">
          <h2 id="titulo-da-ajuda" ref={tituloRef} tabIndex={-1} className="text-lg font-bold leading-snug outline-none">
            {dica.titulo}
          </h2>
          <button type="button" onClick={aoFechar} aria-label="Fechar a ajuda" className="-mr-2 -mt-2 grid h-11 w-11 shrink-0 place-items-center rounded-xl text-lg text-slate-500 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-700">
            ✕
          </button>
        </div>
        <p className={`mt-1 text-[15px] leading-relaxed ${SUAVE.textoSuave}`}>{dica.texto}</p>
        <div className="mt-4 flex items-center gap-2">
          {total > 1 && <span className={`text-xs font-semibold ${SUAVE.textoFraco}`}>{`${indice + 1} de ${total}`}</span>}
          {!ultimo && (
            <button type="button" onClick={aoFechar} className={`min-h-11 rounded-xl px-3 text-sm font-semibold ${SUAVE.textoFraco} hover:bg-slate-100 dark:hover:bg-slate-700`}>
              Pular
            </button>
          )}
          <span className="flex-1" />
          {indice > 0 && (
            <button type="button" onClick={() => aoMudar(indice - 1)} className={`${SUAVE.botaoSecundario} min-h-11 !px-4`}>
              ←
            </button>
          )}
          <button type="button" onClick={() => (ultimo ? aoFechar() : aoMudar(indice + 1))} className={`${SUAVE.botaoPrimario} min-h-11 !px-4`}>
            {ultimo ? "Entendi" : "Próximo →"}
          </button>
        </div>
      </div>
    </div>
  );
}

// "?" do cabeçalho: ajuda da tela aberta.
export function BotaoAjudaDaTela() {
  const ajuda = useAjuda();
  const { aberto: tourAberto } = useTour();
  if (!ajuda) return null;
  return (
    <button type="button" onClick={() => ajuda.abrirAjuda()} disabled={ajuda.aberta || tourAberto} aria-label="Ajuda desta tela" title="Ajuda desta tela" className={`${SUAVE.botaoSecundario} min-h-11 min-w-11 !gap-1.5 !px-3 !py-2`}>
      <span aria-hidden="true" className="font-bold">?</span>
      <span>Ajuda</span>
    </button>
  );
}

// "?" no topo de uma janela (formulário que abre por cima): só aparece se a janela tem dicas.
export function BotaoAjudaDaJanela() {
  const ajuda = useAjuda();
  const ref = useRef<HTMLButtonElement>(null);
  const [tem, setTem] = useState(false);

  useEffect(() => {
    if (!ajuda) return;
    const janela = ref.current?.closest<HTMLElement>(JANELA);
    if (!janela) return;
    // Os campos podem aparecer depois (carregando): confere de novo quando a janela muda.
    const conferir = () => setTem(ajuda.temDicasEm(janela));
    conferir();
    const obs = new MutationObserver(conferir);
    obs.observe(janela, { childList: true, subtree: true });
    return () => obs.disconnect();
  }, [ajuda]);

  if (!ajuda) return null;
  return (
    <button
      ref={ref}
      type="button"
      onClick={() => ajuda.abrirAjuda(ref.current?.closest<HTMLElement>(JANELA))}
      aria-label="Ajuda desta janela"
      title="Ajuda desta janela"
      className={`grid h-11 w-11 shrink-0 place-items-center rounded-full border-2 border-violet-300 text-base font-bold text-violet-700 hover:bg-violet-100 dark:border-violet-300/50 dark:text-violet-200 dark:hover:bg-violet-300/20 ${tem ? "" : "hidden"}`}
    >
      ?
    </button>
  );
}
