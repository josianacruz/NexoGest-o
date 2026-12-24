"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import { chaveTourVisto, chaveTreino, deveAbrirSozinho, lerFeitos, marcarFeito, passosDoTour, progresso, resumoDoTreino, rotuloNoMenu, type PassoDoTour } from "../../lib/tour";
import { chaveTipoDispensado } from "./EscolherTipoDeNegocio";
import { podeAbrirRota } from "../../lib/modulos";
import { useEmpresa } from "./EmpresaContext";
import { SUAVE } from "./tokens";

// Tour guiado do primeiro acesso. Cada passo abre a tela de verdade e destaca o item no menu lateral.
// Abre sozinho uma vez por empresa neste aparelho (depois de escolher o tipo de negócio); o botão "Tutorial" do
// cabeçalho abre de novo quando a pessoa quiser. Os passos dependem do tipo de negócio e dos módulos ligados.

interface ContextoTour {
  aberto: boolean;
  destaque: string | null; // href do item do menu em destaque
  abrir: () => void; // tour completo
  abrirTela: (href: string) => void; // tutorial curto de uma tela (botão ▶ do menu)
  passos: PassoDoTour[];
  feitos: string[]; // telas cujo tutorial já foi visto
}

const Ctx = createContext<ContextoTour>({ aberto: false, destaque: null, abrir: () => {}, abrirTela: () => {}, passos: [], feitos: [] });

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
  const [soDaTela, setSoDaTela] = useState<string | null>(null); // id do passo quando é o tutorial de uma tela só
  const [feitos, setFeitos] = useState<string[]>([]);
  const jaDecidiu = useRef<number | null>(null); // empresa em que já vimos se abre sozinho

  const passos = useMemo<PassoDoTour[]>(
    () => (empresa ? passosDoTour({ modulos: empresa.modulos, comandasHabilitadas: empresa.comandasHabilitadas, tipoNegocio: empresa.tipoNegocio, nicho: empresa.nicho }, (href) => podeAbrirRota(href, empresa)) : []),
    [empresa]
  );

  useEffect(() => {
    if (empresa) setFeitos(lerFeitos(lerArmazenado(chaveTreino(empresa.id))));
  }, [empresa?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  // Tela mostrada no tutorial (completo ou de uma tela) ganha o ✓ no menu.
  const marcar = useCallback(
    (passo: PassoDoTour | undefined) => {
      if (!passo || !empresa || passo.id === "inicio" || passo.id === "fim") return;
      setFeitos((atuais) => {
        const novos = marcarFeito(atuais, passo.id);
        if (novos !== atuais) {
          try {
            localStorage.setItem(chaveTreino(empresa.id), JSON.stringify(novos));
          } catch {
            /* ignora */
          }
        }
        return novos;
      });
    },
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
      setSoDaTela(null);
      setIndice(0);
      setAberto(true);
    }
  }, [carregando, empresa, ehAdmin]);

  const abrir = useCallback(() => {
    setSoDaTela(null);
    setIndice(0);
    setAberto(true);
  }, []);

  const abrirTela = useCallback(
    (href: string) => {
      const p = passos.find((x) => x.href === href && x.id !== "fim");
      if (!p) return;
      setSoDaTela(p.id);
      setIndice(0);
      setAberto(true);
      marcar(p);
    },
    [passos, marcar]
  );

  const encerrar = useCallback(() => {
    // Fechar o tutorial de uma tela não conta como ter visto o tour completo.
    if (empresa && soDaTela === null) {
      try {
        localStorage.setItem(chaveTourVisto(empresa.id), "1");
      } catch {
        /* sem armazenamento: volta a aparecer no próximo acesso */
      }
    }
    setAberto(false);
    setSoDaTela(null);
  }, [empresa, soDaTela]);

  const lista = soDaTela ? passos.filter((p) => p.id === soDaTela) : passos;
  const i = Math.min(indice, Math.max(lista.length - 1, 0));
  const passo = aberto ? (lista[i] ?? null) : null;
  const irPara = useCallback(
    (novo: number) => {
      setIndice(novo);
      marcar(lista[novo]);
    },
    [lista, marcar]
  );

  const valor = useMemo(() => ({ aberto, destaque: passo?.href ?? null, abrir, abrirTela, passos, feitos }), [aberto, passo?.href, abrir, abrirTela, passos, feitos]);

  return (
    <Ctx.Provider value={valor}>
      {children}
      {passo && <CartaoDoTour passo={passo} indice={i} total={lista.length} aoMudar={irPara} aoEncerrar={encerrar} />}
    </Ctx.Provider>
  );
}

function CartaoDoTour({ passo, indice, total, aoMudar, aoEncerrar }: { passo: PassoDoTour; indice: number; total: number; aoMudar: (i: number) => void; aoEncerrar: () => void }) {
  const router = useRouter();
  const pathname = usePathname();
  const tituloRef = useRef<HTMLHeadingElement>(null);
  const { porcento, texto } = progresso(indice, total);
  const ultimo = indice === total - 1;
  const umaTela = total === 1;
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
          <p className={`text-xs font-semibold ${SUAVE.textoFraco}`}>{umaTela ? "Tutorial desta tela" : texto}</p>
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
          {!ultimo && !umaTela && (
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
            {umaTela ? "Entendi ✓" : ultimo ? "Começar a usar" : "Próximo →"}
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
      <span aria-hidden="true">🎓</span>
      <span className="hidden min-[400px]:inline">Tutorial</span>
    </button>
  );
}

// Topo do menu: quanto do treinamento já foi visto.
export function ProgressoDoTreino() {
  const { passos, feitos } = useTour();
  const r = resumoDoTreino(passos, feitos);
  if (r.total === 0) return null;
  const completo = r.feitos === r.total;
  return (
    <div className="px-3 pb-1 pt-2">
      <p className={`flex items-center gap-1.5 text-xs font-semibold ${SUAVE.textoFraco}`}>
        <span aria-hidden="true">🎓</span>
        {completo ? "Treinamento concluído" : `Treinamento: ${r.feitos}/${r.total} concluídos`}
      </p>
      <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-slate-700" role="progressbar" aria-valuemin={0} aria-valuemax={r.total} aria-valuenow={r.feitos} aria-label={`Treinamento: ${r.feitos} de ${r.total} telas vistas`}>
        <div className={`h-full rounded-full transition-[width] duration-300 ${completo ? "bg-emerald-400" : "bg-violet-400"}`} style={{ width: `${r.porcento}%` }} />
      </div>
    </div>
  );
}

// Botão ▶ ao lado de cada item do menu: abre o tutorial daquela tela. Vira ✓ quando já foi visto.
export function BotaoTutorialDaTela({ href, rotulo, aoAbrir }: { href: string; rotulo: string; aoAbrir?: () => void }) {
  const { passos, feitos, abrirTela, aberto } = useTour();
  const passo = passos.find((p) => p.href === href && p.id !== "inicio" && p.id !== "fim");
  if (!passo) return null;
  const visto = feitos.includes(passo.id);
  return (
    <button
      type="button"
      disabled={aberto}
      onClick={() => {
        aoAbrir?.();
        abrirTela(href);
      }}
      aria-label={visto ? `Rever o tutorial de ${rotulo} (já visto)` : `Ver o tutorial de ${rotulo}`}
      title={visto ? "Você já viu. Toque para ver de novo" : "Me mostra como usar esta tela"}
      className={`grid h-10 w-10 shrink-0 place-items-center rounded-full text-sm font-bold transition disabled:opacity-50 ${visto ? "bg-emerald-100 text-emerald-800 hover:bg-emerald-200 dark:bg-emerald-400/20 dark:text-emerald-100" : "border-2 border-violet-300 text-violet-700 hover:bg-violet-100 dark:border-violet-300/50 dark:text-violet-200 dark:hover:bg-violet-300/20"}`}
    >
      <span aria-hidden="true">{visto ? "✓" : "▶"}</span>
    </button>
  );
}
