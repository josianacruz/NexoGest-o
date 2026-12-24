"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { chaveDosPassos, mostrarComecePorAqui, passosIniciais, type Feito } from "../../lib/primeirosPassos";
import { useEmpresa } from "./EmpresaContext";
import { useTour } from "./TourGuiado";
import { SUAVE } from "./tokens";

const hojeMais = (dias: number) => {
  const d = new Date();
  d.setDate(d.getDate() + dias);
  return d.toISOString().slice(0, 10);
};

// Lista da API tem algum item? (só olha o tamanho; erro conta como "não sei", e o passo continua aparecendo)
async function temAlgum(api: (c: string) => Promise<Response>, caminho: string): Promise<boolean> {
  try {
    const r = await api(caminho);
    if (!r.ok) return false;
    const d = await r.json();
    return Array.isArray(d) ? d.length > 0 : false;
  } catch {
    return false;
  }
}

// "Comece por aqui": com a loja zerada, 3 passos com botão grande. Some sozinho quando tudo foi feito
// (e fica guardado neste aparelho para não perguntar de novo à API).
export default function ComecePorAqui({ aoAgendar, atualizar }: { aoAgendar: () => void; atualizar: number }) {
  const { empresa, api } = useEmpresa();
  const { passos: passosDoTour, abrirTela, aberto: tourAberto } = useTour();
  const passos = useMemo(() => (empresa ? passosIniciais(empresa) : []), [empresa]);
  const [feitos, setFeitos] = useState<Set<Feito> | null>(null);
  const [jaConcluido, setJaConcluido] = useState(true);

  useEffect(() => {
    if (!empresa || passos.length === 0) return;
    let concluido = false;
    try {
      concluido = localStorage.getItem(chaveDosPassos(empresa.id)) === "ok";
    } catch {
      /* sem armazenamento: confere na API */
    }
    setJaConcluido(concluido);
    if (concluido) return;
    let vivo = true;
    (async () => {
      const ids = passos.map((p) => p.id);
      const checar: Record<Feito, () => Promise<boolean>> = {
        servico: () => temAlgum(api, "/servicos"),
        cliente: () => temAlgum(api, "/clientes"),
        produto: () => temAlgum(api, "/produtos"),
        agendamento: () => temAlgum(api, `/agendamentos?inicio=${hojeMais(-365)}&fim=${hojeMais(365)}`),
        venda: async () => (empresa.modulos.includes("Vendas") && (await temAlgum(api, "/vendas"))) || (empresa.modulos.includes("Comandas") && (await temAlgum(api, "/comandas"))),
      };
      const resultado = await Promise.all(ids.map(async (id) => [id, await checar[id]()] as const));
      if (!vivo) return;
      const s = new Set(resultado.filter(([, ok]) => ok).map(([id]) => id));
      setFeitos(s);
      if (!mostrarComecePorAqui(passos, s)) {
        try {
          localStorage.setItem(chaveDosPassos(empresa.id), "ok");
        } catch {
          /* ignora */
        }
      }
    })();
    return () => {
      vivo = false;
    };
  }, [empresa?.id, passos, atualizar]);

  if (!empresa || jaConcluido || !feitos || !mostrarComecePorAqui(passos, feitos)) return null;

  const temTutorial = (href: string | null) => !!href && passosDoTour.some((p) => p.href === href && p.id !== "inicio" && p.id !== "fim");

  return (
    <section aria-label="Comece por aqui" className={`${SUAVE.cartao} border-violet-200 bg-violet-50/60 p-5 dark:border-violet-300/30 dark:bg-violet-300/10`}>
      <h2 className="text-lg font-bold">Comece por aqui</h2>
      <p className={`mt-1 text-sm ${SUAVE.textoSuave}`}>São {passos.length} passos rápidos. Depois disso o sistema já está pronto para o dia a dia.</p>
      <ol className="mt-4 grid gap-3">
        {passos.map((p, n) => {
          const feito = feitos.has(p.id);
          return (
            <li key={p.id} className={`flex flex-wrap items-center gap-3 rounded-2xl bg-white p-3 dark:bg-slate-800 ${feito ? "opacity-70" : ""}`}>
              <span aria-hidden="true" className={`grid h-9 w-9 shrink-0 place-items-center rounded-full text-sm font-bold ${feito ? "bg-emerald-100 text-emerald-900 dark:bg-emerald-400/20 dark:text-emerald-100" : "bg-violet-200 text-violet-950 dark:bg-violet-300/25 dark:text-violet-50"}`}>
                {feito ? "✓" : n + 1}
              </span>
              <span className={`min-w-0 flex-1 text-sm font-medium ${feito ? "line-through" : ""}`}>
                {p.texto}
                {feito && <span className="sr-only"> (feito)</span>}
              </span>
              {!feito && (
                <span className="flex w-full flex-wrap gap-2 sm:w-auto">
                  {p.href ? (
                    <Link href={p.href} className={`${SUAVE.botaoPrimario} flex-1 sm:flex-none`}>
                      {p.botao}
                    </Link>
                  ) : (
                    <button type="button" onClick={aoAgendar} className={`${SUAVE.botaoPrimario} flex-1 sm:flex-none`}>
                      {p.botao}
                    </button>
                  )}
                  {temTutorial(p.tutorial) && (
                    <button type="button" disabled={tourAberto} onClick={() => abrirTela(p.tutorial!)} className={`${SUAVE.botaoSecundario} flex-1 sm:flex-none`}>
                      ▶ Me mostra como
                    </button>
                  )}
                </span>
              )}
            </li>
          );
        })}
      </ol>
    </section>
  );
}
