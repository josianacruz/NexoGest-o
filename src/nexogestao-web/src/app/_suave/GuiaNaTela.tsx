"use client";

import { createContext, useCallback, useContext, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import { posicaoDoBalao } from "../../lib/ajuda";
import { melhorCandidato } from "../../lib/guiaNaTela";
import type { PassoGuiado } from "../../lib/buscaDeDuvidas";
import { SUAVE } from "./tokens";

// "Me mostra na tela": em vez de só explicar, a assistente aponta o botão ou campo de verdade na tela aberta,
// um passo de cada vez ("1 de 3: toque em + Novo produto"). Quando a pessoa toca no botão (ou preenche o campo),
// o balão passa sozinho para o próximo. Tem Voltar, Pular e, no fim, Ver de novo.
// Os botões são achados pelo texto que aparece neles (o mesmo da resposta), então funciona em qualquer tela.
// O balão não tranca a tela: a pessoa toca no botão de verdade.

interface Guia {
  href: string;
  titulo: string;
  passos: PassoGuiado[];
}

interface ContextoGuia {
  ativo: boolean;
  guiar: (guia: Guia) => void;
}

const Ctx = createContext<ContextoGuia>({ ativo: false, guiar: () => {} });

export function useGuia() {
  return useContext(Ctx);
}

const JANELA = '[role="dialog"][aria-modal="true"]';
const CLICAVEIS = 'button, a[href], [role="button"], [role="tab"], [role="link"], [role="menuitem"], summary, label';
const CAMPOS = "input:not([type=hidden]):not([type=checkbox]):not([type=radio]), textarea, select";
const ESPERA_MAXIMA = 6000; // ms procurando o elemento (a tela pode estar carregando ou a janela abrindo)

function visivel(el: Element) {
  const r = el.getBoundingClientRect();
  if (r.width === 0 || r.height === 0) return false;
  const estilo = window.getComputedStyle(el);
  return estilo.visibility !== "hidden" && estilo.display !== "none";
}

// Com uma janela aberta por cima, só ela importa (o resto da tela está escurecido).
function raizDaTela(): ParentNode {
  const janelas = Array.from(document.querySelectorAll<HTMLElement>(JANELA)).filter(visivel);
  return janelas[janelas.length - 1] ?? document;
}

function textoDe(el: Element) {
  const texto = (el.textContent ?? "").trim();
  return texto || el.getAttribute("aria-label") || el.getAttribute("title") || "";
}

function acharCampo(raiz: ParentNode, rotulo: string): HTMLElement | null {
  const rotulos = Array.from(raiz.querySelectorAll<HTMLElement>("label, legend")).filter(visivel);
  const i = melhorCandidato(rotulos.map(textoDe), rotulo);
  if (i >= 0) {
    const r = rotulos[i];
    const porId = r instanceof HTMLLabelElement && r.htmlFor ? document.getElementById(r.htmlFor) : null;
    const campo = porId ?? r.querySelector<HTMLElement>(CAMPOS) ?? r.parentElement?.querySelector<HTMLElement>(CAMPOS) ?? null;
    if (campo && visivel(campo)) return campo;
  }
  // Campo sem rótulo visível: pelo aria-label ou pelo texto de exemplo.
  const campos = Array.from(raiz.querySelectorAll<HTMLElement>(CAMPOS)).filter(visivel);
  const j = melhorCandidato(campos.map((c) => c.getAttribute("aria-label") || c.getAttribute("placeholder") || ""), rotulo);
  return j >= 0 ? campos[j] : null;
}

function acharElemento(p: PassoGuiado): HTMLElement | null {
  const raiz = raizDaTela();
  if (p.alvo) {
    const marcado = Array.from(raiz.querySelectorAll<HTMLElement>(`[data-ajuda="${CSS.escape(p.alvo)}"]`)).find(visivel);
    if (marcado) return marcado;
  }
  if (p.campo) return acharCampo(raiz, p.rotulo);
  const candidatos = Array.from(raiz.querySelectorAll<HTMLElement>(CLICAVEIS)).filter((el) => visivel(el) && !el.closest("[data-guia-balao]"));
  const i = melhorCandidato(candidatos.map(textoDe), p.rotulo);
  return i >= 0 ? candidatos[i] : null;
}

export function GuiaProvider({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const pathname = usePathname();
  const [guia, setGuia] = useState<Guia | null>(null);
  const [indice, setIndice] = useState(0);
  const [terminou, setTerminou] = useState(false);

  const guiar = useCallback(
    (g: Guia) => {
      if (g.passos.length === 0) return;
      setIndice(0);
      setTerminou(false);
      setGuia(g);
      if (pathname !== g.href) router.push(g.href);
    },
    [pathname, router]
  );

  const fechar = useCallback(() => {
    setGuia(null);
    setTerminou(false);
  }, []);

  const proximo = useCallback(() => {
    if (!guia) return;
    if (indice >= guia.passos.length - 1) setTerminou(true);
    else setIndice(indice + 1);
  }, [guia, indice]);

  const deNovo = useCallback(() => {
    if (!guia) return;
    setTerminou(false);
    setIndice(0);
    if (pathname !== guia.href) router.push(guia.href);
  }, [guia, pathname, router]);

  const valor = useMemo(() => ({ ativo: !!guia, guiar }), [guia, guiar]);
  const passo = guia && !terminou ? guia.passos[Math.min(indice, guia.passos.length - 1)] : null;

  return (
    <Ctx.Provider value={valor}>
      {children}
      {guia && (
        <BalaoDoPasso
          key={terminou ? "fim" : `${indice}`}
          titulo={guia.titulo}
          passo={passo}
          indice={indice}
          total={guia.passos.length}
          aoAvancar={proximo}
          aoVoltar={() => setIndice((i) => Math.max(0, i - 1))}
          aoFechar={fechar}
          aoVerDeNovo={deNovo}
        />
      )}
    </Ctx.Provider>
  );
}

function BalaoDoPasso({
  titulo,
  passo,
  indice,
  total,
  aoAvancar,
  aoVoltar,
  aoFechar,
  aoVerDeNovo,
}: {
  titulo: string;
  passo: PassoGuiado | null; // null = terminou
  indice: number;
  total: number;
  aoAvancar: () => void;
  aoVoltar: () => void;
  aoFechar: () => void;
  aoVerDeNovo: () => void;
}) {
  const balaoRef = useRef<HTMLDivElement>(null);
  const [el, setEl] = useState<HTMLElement | null>(null);
  const [rect, setRect] = useState<DOMRect | null>(null);
  const [naoAchou, setNaoAchou] = useState(false);
  const [tam, setTam] = useState({ largura: 320, altura: 160 });
  const avancar = useRef(aoAvancar);
  avancar.current = aoAvancar;

  // Procura o elemento do passo (a tela pode estar abrindo) e acompanha onde ele está.
  useEffect(() => {
    if (!passo) return;
    const inicio = Date.now();
    let atual: HTMLElement | null = null;
    let rolou = false;
    const olhar = () => {
      if (!atual || !atual.isConnected || !visivel(atual)) {
        atual = acharElemento(passo);
        setEl(atual);
        rolou = false;
      }
      if (atual) {
        if (!rolou) {
          atual.scrollIntoView({ block: "center", behavior: "smooth" });
          rolou = true;
        }
        setRect(atual.getBoundingClientRect());
        setNaoAchou(false);
      } else {
        setRect(null);
        if (Date.now() - inicio > ESPERA_MAXIMA) setNaoAchou(true);
      }
    };
    olhar();
    const t = window.setInterval(olhar, 250);
    return () => window.clearInterval(t);
  }, [passo]);

  // A pessoa fez o passo: tocou no botão, ou preencheu o campo e saiu dele.
  useEffect(() => {
    if (!passo || !el) return;
    let passou = false;
    const seguir = () => {
      if (passou) return;
      passou = true;
      window.setTimeout(() => avancar.current(), 350); // deixa a janela abrir ou a tela trocar
    };
    if (passo.campo) {
      const mudou = () => {
        const v = (el as HTMLInputElement).value;
        if (typeof v === "string" && v.trim()) seguir();
      };
      el.addEventListener("change", mudou);
      return () => el.removeEventListener("change", mudou);
    }
    const tocou = (e: Event) => {
      if (e.target instanceof Node && el.contains(e.target)) seguir();
    };
    document.addEventListener("click", tocou, true);
    return () => document.removeEventListener("click", tocou, true);
  }, [passo, el]);

  useEffect(() => {
    const tecla = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.stopPropagation();
        aoFechar();
      }
    };
    window.addEventListener("keydown", tecla, true);
    return () => window.removeEventListener("keydown", tecla, true);
  }, [aoFechar]);

  const texto = !passo ? "Pronto, você conseguiu! 🎉 Se esquecer, é só me chamar de novo no 💬 Dúvida." : naoAchou ? `Não achei "${passo.rotulo.split("|")[0]}" nesta tela. Procure ele por aqui, ou toque em Próximo.` : passo.texto;

  useLayoutEffect(() => {
    const b = balaoRef.current;
    if (b) setTam({ largura: b.offsetWidth, altura: b.offsetHeight });
  }, [texto]);

  const tela = typeof window === "undefined" ? { largura: 400, altura: 800 } : { largura: window.innerWidth, altura: window.innerHeight };
  const pos = passo && rect ? posicaoDoBalao(rect, tela, tam) : null;
  const folga = 6;

  return (
    <>
      {pos && rect && (
        <div
          aria-hidden="true"
          className="pointer-events-none fixed z-[80] rounded-2xl ring-4 ring-violet-500 transition-all duration-200"
          style={{ top: rect.top - folga, left: rect.left - folga, width: rect.width + folga * 2, height: rect.height + folga * 2, boxShadow: "0 0 0 9999px rgba(15, 23, 42, 0.35)" }}
        />
      )}
      <div
        ref={balaoRef}
        data-guia-balao=""
        role="region"
        aria-label="Passo a passo na tela"
        aria-live="polite"
        className="fixed z-[81] w-[min(92vw,330px)] rounded-3xl border-2 border-violet-300 bg-white p-4 text-slate-800 shadow-2xl dark:border-violet-300/40 dark:bg-slate-800 dark:text-slate-100"
        style={pos ? { top: pos.top, left: pos.left } : { bottom: 16, left: "50%", transform: "translateX(-50%)" }}
      >
        {pos && (
          <span
            aria-hidden="true"
            className={`absolute h-4 w-4 rotate-45 border-violet-300 bg-white dark:border-violet-300/40 dark:bg-slate-800 ${pos.embaixo ? "-top-2.5 border-l-2 border-t-2" : "-bottom-2.5 border-b-2 border-r-2"}`}
            style={{ left: pos.seta - 8 }}
          />
        )}
        <div className="flex items-start justify-between gap-2">
          <p className={`text-xs font-semibold ${SUAVE.textoFraco}`}>{passo ? `${titulo} · ${indice + 1} de ${total}` : titulo}</p>
          <button type="button" onClick={aoFechar} aria-label="Fechar o passo a passo" className="-mr-2 -mt-2 grid h-10 w-10 shrink-0 place-items-center rounded-xl text-slate-500 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-700">
            ✕
          </button>
        </div>
        <p className="mt-1 text-[15px] font-semibold leading-relaxed">{texto}</p>
        {passo && !naoAchou && !passo.campo && !passo.alvo && <p className={`mt-1 text-xs ${SUAVE.textoFraco}`}>Quando você tocar, eu mostro o próximo.</p>}
        <div className="mt-3 flex items-center gap-2">
          {passo ? (
            <>
              <button type="button" onClick={aoFechar} className={`min-h-10 rounded-xl px-3 text-sm font-semibold ${SUAVE.textoFraco} hover:bg-slate-100 dark:hover:bg-slate-700`}>
                Pular
              </button>
              <span className="flex-1" />
              {indice > 0 && (
                <button type="button" onClick={aoVoltar} aria-label="Voltar um passo" className={`${SUAVE.botaoSecundario} min-h-10 !px-3`}>
                  ← Voltar
                </button>
              )}
              {(passo.campo || passo.alvo || naoAchou) && (
                <button type="button" onClick={aoAvancar} className={`${SUAVE.botaoPrimario} min-h-10 !px-3`}>
                  {naoAchou ? "Próximo →" : passo.campo ? "Pronto →" : "Entendi"}
                </button>
              )}
            </>
          ) : (
            <>
              <button type="button" onClick={aoVerDeNovo} className={`${SUAVE.botaoSecundario} min-h-10 !px-3`}>
                Ver de novo
              </button>
              <span className="flex-1" />
              <button type="button" onClick={aoFechar} className={`${SUAVE.botaoPrimario} min-h-10 !px-4`}>
                Fechar
              </button>
            </>
          )}
        </div>
      </div>
    </>
  );
}
