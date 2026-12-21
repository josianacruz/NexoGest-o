"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import { chaveTourVisto, deveAbrirSozinho, passosDoTour, progresso, rotuloNoMenu, type PassoDoTour } from "../../lib/tour";
import { chaveTipoDispensado } from "./EscolherTipoDeNegocio";
import { useEmpresa } from "./EmpresaContext";
import { SUAVE } from "./tokens";

// Tour guiado do primeiro acesso. Cada passo abre a tela de verdade e destaca o item no menu lateral.
// Abre sozinho uma vez por empresa neste aparelho (depois de escolher o tipo de negócio); o botão "Tutorial" do
// cabeçalho abre de novo quando a pessoa quiser. Os passos dependem do tipo de negócio e dos módulos ligados.

interface ContextoTour {
  aberto: boolean;
  destaque: string | null; // href do item do menu em destaque
  abrir: () => void;
}

const Ctx = createContext<ContextoTour>({ aberto: false, destaque: null, abrir: () => {} });

export function useTour() {
  return useContext(Ctx);
}

function lerArmazenado(chave: string): string | null {
  try {
    return localStorage.getItem(chave);
  } catch {
    return null;
  }
}

export function TourProvider({ children }: { children: React.ReactNode }) {
  const { empresa, ehAdmin, carregando } = useEmpresa();
  const [aberto, setAberto] = useState(false);
  const [indice, setIndice] = useState(0);
  const jaDecidiu = useRef<number | null>(null); // empresa em que já vimos se abre sozinho

  const passos = useMemo<PassoDoTour[]>(
    () => (empresa ? passosDoTour({ modulos: empresa.modulos, comandasHabilitadas: empresa.comandasHabilitadas, tipoNegocio: empresa.tipoNegocio }) : []),
    [empresa]
  );

  // Primeiro acesso: abre sozinho uma vez. Enquanto a janela "Qual é o seu tipo de negócio?" estiver aberta, espera.
  useEffect(() => {
    if (carregando || !empresa || jaDecidiu.current === empresa.id) return;
    const tipoPendente = empresa.precisaEscolherTipo && lerArmazenado(chaveTipoDispensado(empresa.id)) !== "1";
    if (tipoPendente) return;
    jaDecidiu.current = empresa.id;
    const jaViu = lerArmazenado(chaveTourVisto(empresa.id)) === "1";
    if (deveAbrirSozinho({ ehAdmin, precisaEscolherTipo: false, jaViu })) {
      setIndice(0);
      setAberto(true);
    }
  }, [carregando, empresa, ehAdmin]);

  const abrir = useCallback(() => {
    setIndice(0);
    setAberto(true);
  }, []);

  const encerrar = useCallback(() => {
    if (empresa) {
      try {
        localStorage.setItem(chaveTourVisto(empresa.id), "1");
      } catch {
        /* sem armazenamento: volta a aparecer no próximo acesso */
      }
    }
    setAberto(false);
  }, [empresa]);

  const passo = aberto ? (passos[Math.min(indice, passos.length - 1)] ?? null) : null;
  const valor = useMemo(() => ({ aberto, destaque: passo?.href ?? null, abrir }), [aberto, passo?.href, abrir]);

  return (
    <Ctx.Provider value={valor}>
      {children}
      {passo && <CartaoDoTour passo={passo} indice={Math.min(indice, passos.length - 1)} total={passos.length} aoMudar={setIndice} aoEncerrar={encerrar} />}
    </Ctx.Provider>
  );
}

function CartaoDoTour({ passo, indice, total, aoMudar, aoEncerrar }: { passo: PassoDoTour; indice: number; total: number; aoMudar: (i: number) => void; aoEncerrar: () => void }) {
  const router = useRouter();
  const pathname = usePathname();
  const tituloRef = useRef<HTMLHeadingElement>(null);
  const { porcento, texto } = progresso(indice, total);
  const ultimo = indice === total - 1;
  const noMenu = rotuloNoMenu(passo);

  // Cada passo leva para a tela de verdade.
  useEffect(() => {
    if (pathname !== passo.href) router.push(passo.href);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [passo.href]);

  // Leitor de tela e teclado: o foco vai para o título de cada passo.
  useEffect(() => {
    tituloRef.current?.focus();
  }, [passo.id]);

  // Esc fecha o tour (igual a "Pular").
  useEffect(() => {
    const tecla = (e: KeyboardEvent) => {
      if (e.key === "Escape") aoEncerrar();
    };
    window.addEventListener("keydown", tecla);
    return () => window.removeEventListener("keydown", tecla);
  }, [aoEncerrar]);

  return (
    <div className="pointer-events-none fixed inset-x-0 bottom-0 z-[60] flex justify-center p-3 sm:inset-x-auto sm:right-6 sm:bottom-6 sm:p-0">
      <section
        role="dialog"
        aria-modal="false"
        aria-labelledby="titulo-do-tour"
        aria-describedby="texto-do-tour"
        className="pointer-events-auto w-full max-w-md rounded-3xl border-2 border-violet-300 bg-white p-5 text-slate-800 shadow-2xl shadow-violet-900/15 dark:border-violet-300/40 dark:bg-slate-800 dark:text-slate-100"
      >
        <div className="h-2 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-slate-700" role="progressbar" aria-valuemin={1} aria-valuemax={total} aria-valuenow={indice + 1} aria-label={texto}>
          <div className="h-full rounded-full bg-violet-400 transition-[width] duration-300" style={{ width: `${porcento}%` }} />
        </div>

        <div className="mt-3 flex items-start justify-between gap-3">
          <p className={`text-xs font-semibold ${SUAVE.textoFraco}`}>{texto}</p>
          <button type="button" onClick={aoEncerrar} aria-label="Fechar o tutorial" className="-mr-2 -mt-2 grid h-11 w-11 place-items-center rounded-xl text-lg text-slate-500 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-700">
            ✕
          </button>
        </div>

        <h2 id="titulo-do-tour" ref={tituloRef} tabIndex={-1} className="flex items-center gap-2 text-lg font-bold leading-snug outline-none">
          <span aria-hidden="true" className="text-2xl">
            {passo.icone}
          </span>
          {passo.titulo}
        </h2>
        <div id="texto-do-tour" className={`mt-2 space-y-2 text-[15px] leading-relaxed ${SUAVE.textoSuave}`}>
          {noMenu && (
            <p className={`text-xs font-semibold md:hidden ${SUAVE.textoFraco}`}>
              No menu ☰: {passo.icone} {noMenu}
            </p>
          )}
          <p>{passo.texto}</p>
          {passo.dica && (
            <p className={`rounded-2xl px-3 py-2 text-sm ${SUAVE.seloInfo}`}>
              <span className="font-semibold">Dica: </span>
              {passo.dica}
            </p>
          )}
        </div>

        <div className="mt-4 flex items-center gap-2">
          {!ultimo && (
            <button type="button" onClick={aoEncerrar} className={`min-h-11 rounded-xl px-3 text-sm font-semibold ${SUAVE.textoFraco} hover:bg-slate-100 dark:hover:bg-slate-700`}>
              Pular
            </button>
          )}
          <span className="flex-1" />
          {indice > 0 && (
            <button type="button" onClick={() => aoMudar(indice - 1)} className={`${SUAVE.botaoSecundario} min-h-11 !px-4`}>
              ← Voltar
            </button>
          )}
          <button type="button" onClick={() => (ultimo ? aoEncerrar() : aoMudar(indice + 1))} className={`${SUAVE.botaoPrimario} min-h-11 !px-4`}>
            {ultimo ? "Começar a usar" : "Próximo →"}
          </button>
        </div>
      </section>
    </div>
  );
}

// Botão do cabeçalho para ver o tour de novo.
export function BotaoTutorial() {
  const { abrir, aberto } = useTour();
  return (
    <button type="button" onClick={abrir} disabled={aberto} aria-label="Ver o tutorial" className={`${SUAVE.botaoSecundario} min-h-11 !gap-1.5 !px-3 !py-2`}>
      <span aria-hidden="true">❓</span>
      <span className="hidden min-[400px]:inline">Tutorial</span>
    </button>
  );
}
