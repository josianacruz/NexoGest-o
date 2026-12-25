"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { SUAVE } from "./tokens";

// Configurações com vários cartões (nome, horário, WhatsApp, Pix): cada cartão avisa aqui quando tem mudança sem salvar.
// Embaixo da tela aparece uma barra fixa "Você mudou algo e ainda não salvou" com um botão só, "Salvar alterações",
// que salva tudo o que está pendente. Os botões de cada cartão continuam funcionando.
type Salvar = () => Promise<boolean>;

interface Contexto {
  marcar: (id: string, rotulo: string | null, salvar: Salvar | null) => void;
}

const Ctx = createContext<Contexto | null>(null);

export function usePendente(id: string, rotulo: string, alterado: boolean, salvar: Salvar) {
  const c = useContext(Ctx);
  const atual = useRef(salvar);
  useEffect(() => {
    atual.current = salvar;
  });
  useEffect(() => {
    if (!c) return;
    c.marcar(id, alterado ? rotulo : null, alterado ? () => atual.current() : null);
    return () => c.marcar(id, null, null);
  }, [c, id, rotulo, alterado]);
}

export function SalvarAlteracoesProvider({ children }: { children: React.ReactNode }) {
  const [pendentes, setPendentes] = useState<Record<string, string>>({});
  const salvadores = useRef<Record<string, Salvar>>({});
  const [salvando, setSalvando] = useState(false);
  const [resultado, setResultado] = useState<{ tipo: "ok" | "erro"; texto: string } | null>(null);

  const marcar = useCallback((id: string, rotulo: string | null, salvar: Salvar | null) => {
    if (salvar) salvadores.current[id] = salvar;
    else delete salvadores.current[id];
    setPendentes((p) => {
      if (rotulo === null) {
        if (!(id in p)) return p;
        const resto = { ...p };
        delete resto[id];
        return resto;
      }
      return p[id] === rotulo ? p : { ...p, [id]: rotulo };
    });
    if (rotulo !== null) setResultado(null);
  }, []);

  const valor = useMemo(() => ({ marcar }), [marcar]);
  const nomes = Object.values(pendentes);

  // Fechar ou recarregar a página com mudança sem salvar: o navegador pergunta antes.
  useEffect(() => {
    if (nomes.length === 0) return;
    const aviso = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = "";
    };
    window.addEventListener("beforeunload", aviso);
    return () => window.removeEventListener("beforeunload", aviso);
  }, [nomes.length]);

  async function salvarTudo() {
    if (salvando) return;
    setSalvando(true);
    setResultado(null);
    const falhas: string[] = [];
    try {
      for (const [id, rotulo] of Object.entries(pendentes)) {
        const s = salvadores.current[id];
        if (!s) continue;
        const ok = await s().catch(() => false);
        if (!ok) falhas.push(rotulo);
      }
    } finally {
      setSalvando(false);
    }
    setResultado(falhas.length ? { tipo: "erro", texto: `Não deu para salvar: ${falhas.join(", ")}. Veja o aviso no cartão.` } : { tipo: "ok", texto: "Tudo salvo." });
  }

  return (
    <Ctx.Provider value={valor}>
      {children}
      {(nomes.length > 0 || resultado) && (
        <div className="sticky bottom-24 z-20 mx-auto w-full max-w-3xl px-4 pb-4 sm:px-5 md:bottom-4">
          <div role="status" className={`${SUAVE.cartao} flex flex-wrap items-center gap-3 border-violet-300 p-4 shadow-lg dark:border-violet-300/40`}>
            <p className="min-w-0 flex-1 text-sm">
              {nomes.length > 0 ? (
                <>
                  <strong>Você mudou algo e ainda não salvou</strong>
                  <span className={`block text-xs ${SUAVE.textoSuave}`}>{nomes.join(", ")}</span>
                </>
              ) : (
                <strong className={resultado?.tipo === "erro" ? "text-rose-800 dark:text-rose-200" : "text-emerald-800 dark:text-emerald-200"}>{resultado?.texto}</strong>
              )}
            </p>
            {nomes.length > 0 ? (
              <button type="button" onClick={salvarTudo} disabled={salvando} className={`${SUAVE.botaoPrimario} w-full sm:w-auto`}>
                {salvando ? "Salvando…" : "Salvar alterações"}
              </button>
            ) : (
              <button type="button" onClick={() => setResultado(null)} className={`${SUAVE.botaoSecundario} w-full sm:w-auto`}>
                Ok
              </button>
            )}
          </div>
          {nomes.length > 0 && resultado?.tipo === "erro" && <p className={`mt-2 rounded-2xl p-3 text-sm ${SUAVE.seloErro}`}>{resultado.texto}</p>}
        </div>
      )}
    </Ctx.Provider>
  );
}
