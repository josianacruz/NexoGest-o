"use client";

import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import Nav from "../../../_components/Nav";
import PageHeader from "../../../_components/PageHeader";
import { botaoSecundario, cardStyle, inputStyle } from "../../../_components/ui";
import { API_URL, MODULO_INDISPONIVEL_MSG } from "../../../../lib/api";
import { escolherEmpresa } from "../../../../lib/empresaAtiva";
import { buscarMinhasEmpresas } from "../../../../lib/minhasEmpresas";
import { horaCurta, periodoDoRelatorio, tempoEscrito, type PeriodoDoRelatorio } from "../../../../lib/entregas";

interface Entrega {
  numero: number;
  cliente: string | null;
  motoboy: string;
  saiuEm: string | null;
  entregueEm: string | null;
  minutosNaRua: number | null;
  minutosDoPedido: number | null;
  total: number;
}

interface Resumo {
  entregas: number;
  mediaNaRua: number | null;
  mediaDoPedido: number | null;
  maisDemorada: Entrega | null;
  maisRapida: Entrega | null;
  valor: number;
}

interface Relatorio {
  de: string;
  ate: string;
  resumo: Resumo;
  porMotoboy: { motoboy: string; resumo: Resumo }[];
  entregas: Entrega[];
}

const brl = (v: number) => `R$ ${v.toFixed(2).replace(".", ",")}`;
const diaCurto = (iso: string | null) => (iso ? new Date(iso).toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit", timeZone: "America/Sao_Paulo" }) : "");
const PERIODOS: { id: PeriodoDoRelatorio; rotulo: string }[] = [
  { id: "hoje", rotulo: "Hoje" },
  { id: "ontem", rotulo: "Ontem" },
  { id: "7dias", rotulo: "7 dias" },
  { id: "mes", rotulo: "Este mês" },
];

// Relatório de entregas: quantas cada motoboy fez, quanto tempo ficou na rua (saiu até chegar)
// e quanto o cliente esperou (do pedido até a entrega). Conta só o que já foi entregue.
export default function RelatorioDeEntregasPage() {
  const router = useRouter();
  const [empresaId, setEmpresaId] = useState<number | null>(null);
  const [empresaNome, setEmpresaNome] = useState("");
  const [comandasHabilitadas, setComandasHabilitadas] = useState(true);
  const [periodo, setPeriodo] = useState(() => periodoDoRelatorio("hoje"));
  const [dados, setDados] = useState<Relatorio | null>(null);
  const [erro, setErro] = useState<string | null>(null);

  const carregar = useCallback(async (id: number, de: string, ate: string) => {
    setErro(null);
    const r = await fetch(`${API_URL}/api/empresas/${id}/entregas/relatorio?de=${de}&ate=${ate}`, {
      headers: { Authorization: `Bearer ${localStorage.getItem("nexo_token")}` },
      cache: "no-store",
    }).catch(() => null);
    if (!r) return setErro("Sem conexão. Tente de novo.");
    if (r.status === 403) return setErro(MODULO_INDISPONIVEL_MSG);
    if (!r.ok) return setErro((await r.json().catch(() => null))?.mensagem ?? "Não foi possível abrir o relatório.");
    setDados(await r.json());
  }, []);

  useEffect(() => {
    (async () => {
      const t = localStorage.getItem("nexo_token");
      if (!t) return router.push("/login");
      const res = await buscarMinhasEmpresas(t);
      if (res.status === 401) return router.push("/login");
      const empresas = await res.json();
      if (!empresas.length) return;
      const e = escolherEmpresa(empresas);
      setEmpresaId(e.id);
      setEmpresaNome(e.nome);
      setComandasHabilitadas(e.comandasHabilitadas ?? true);
    })();
  }, [router]);

  useEffect(() => {
    if (empresaId) carregar(empresaId, periodo.de, periodo.ate);
  }, [empresaId, periodo, carregar]);

  const r = dados?.resumo;

  return (
    <>
      <Nav empresaNome={empresaNome} comandasHabilitadas={comandasHabilitadas} />
      <main className="max-w-5xl mx-auto px-4 sm:px-5 py-8 w-full min-w-0 space-y-5">
        <PageHeader
          titulo="Relatório de entregas"
          acao={
            <div className="flex flex-wrap gap-2 print:hidden">
              <button type="button" className={botaoSecundario} onClick={() => window.print()}>
                🖨️ Imprimir
              </button>
              <Link href="/entregas" className={botaoSecundario}>
                Voltar para Entregas
              </Link>
            </div>
          }
        />

        <div className="flex flex-wrap items-end gap-2 print:hidden">
          {PERIODOS.map((p) => {
            const intervalo = periodoDoRelatorio(p.id);
            const ativo = intervalo.de === periodo.de && intervalo.ate === periodo.ate;
            return (
              <button
                key={p.id}
                type="button"
                onClick={() => setPeriodo(intervalo)}
                className={`min-h-11 rounded-full px-4 text-sm font-semibold ${ativo ? "bg-violet-600 text-white" : "bg-black/5 text-black/70 dark:bg-white/10 dark:text-white/70"}`}
              >
                {p.rotulo}
              </button>
            );
          })}
          <label className="text-xs">
            De
            <input type="date" value={periodo.de} onChange={(e) => e.target.value && setPeriodo((v) => ({ ...v, de: e.target.value }))} className={`${inputStyle} ml-1`} />
          </label>
          <label className="text-xs">
            Até
            <input type="date" value={periodo.ate} onChange={(e) => e.target.value && setPeriodo((v) => ({ ...v, ate: e.target.value }))} className={`${inputStyle} ml-1`} />
          </label>
        </div>

        {erro && <p className="text-sm text-red-600">{erro}</p>}
        {!dados ? (
          !erro && <p className="text-sm text-black/60 dark:text-white/60">Carregando...</p>
        ) : r && r.entregas === 0 ? (
          <div className={`${cardStyle} p-6 text-center text-sm text-black/60 dark:text-white/60`}>Nenhuma entrega concluída nesse período.</div>
        ) : r ? (
          <>
            <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
              {[
                { rotulo: "Entregas", valor: String(r.entregas) },
                { rotulo: "Tempo médio na rua", valor: tempoEscrito(r.mediaNaRua) },
                { rotulo: "Cliente esperou em média", valor: tempoEscrito(r.mediaDoPedido) },
                { rotulo: "Valor entregue", valor: brl(r.valor) },
              ].map((c) => (
                <div key={c.rotulo} className={`${cardStyle} p-4`}>
                  <p className="text-xs text-black/60 dark:text-white/60">{c.rotulo}</p>
                  <p className="mt-1 text-2xl font-bold">{c.valor}</p>
                </div>
              ))}
            </div>
            {r.maisDemorada && (
              <p className="text-sm text-black/70 dark:text-white/70">
                Mais demorada: pedido #{r.maisDemorada.numero} com {r.maisDemorada.motoboy}, {tempoEscrito(r.maisDemorada.minutosNaRua)} na rua.
                {r.maisRapida && r.maisRapida.numero !== r.maisDemorada.numero && ` Mais rápida: #${r.maisRapida.numero}, ${tempoEscrito(r.maisRapida.minutosNaRua)}.`}
              </p>
            )}

            <section className="space-y-2">
              <h2 className="text-sm font-semibold">Por motoboy</h2>
              <div className={`${cardStyle} overflow-x-auto`}>
                <table className="w-full text-sm">
                  <thead className="text-left text-xs text-black/60 dark:text-white/60">
                    <tr>
                      <th className="p-3">Motoboy</th>
                      <th className="p-3">Entregas</th>
                      <th className="p-3">Média na rua</th>
                      <th className="p-3">Mais demorada</th>
                      <th className="p-3">Valor</th>
                    </tr>
                  </thead>
                  <tbody>
                    {dados.porMotoboy.map((m) => (
                      <tr key={m.motoboy} className="border-t border-black/5 dark:border-white/10">
                        <td className="p-3 font-medium">🛵 {m.motoboy}</td>
                        <td className="p-3">{m.resumo.entregas}</td>
                        <td className="p-3">{tempoEscrito(m.resumo.mediaNaRua)}</td>
                        <td className="p-3">{m.resumo.maisDemorada ? `#${m.resumo.maisDemorada.numero} · ${tempoEscrito(m.resumo.maisDemorada.minutosNaRua)}` : "—"}</td>
                        <td className="p-3">{brl(m.resumo.valor)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>

            <section className="space-y-2">
              <h2 className="text-sm font-semibold">Cada entrega</h2>
              <div className={`${cardStyle} overflow-x-auto`}>
                <table className="w-full text-sm">
                  <thead className="text-left text-xs text-black/60 dark:text-white/60">
                    <tr>
                      <th className="p-3">Pedido</th>
                      <th className="p-3">Motoboy</th>
                      <th className="p-3">Saiu</th>
                      <th className="p-3">Chegou</th>
                      <th className="p-3">Na rua</th>
                      <th className="p-3">Cliente esperou</th>
                    </tr>
                  </thead>
                  <tbody>
                    {dados.entregas.map((e) => (
                      <tr key={`${e.numero}-${e.entregueEm}`} className="border-t border-black/5 dark:border-white/10">
                        <td className="p-3">
                          #{e.numero}
                          {e.cliente && <span className="block text-xs text-black/60 dark:text-white/60">{e.cliente}</span>}
                        </td>
                        <td className="p-3">{e.motoboy}</td>
                        <td className="p-3">
                          {dados.de !== dados.ate && `${diaCurto(e.saiuEm)} `}
                          {horaCurta(e.saiuEm)}
                        </td>
                        <td className="p-3">{horaCurta(e.entregueEm)}</td>
                        <td className="p-3 font-semibold">{tempoEscrito(e.minutosNaRua)}</td>
                        <td className="p-3">{tempoEscrito(e.minutosDoPedido)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          </>
        ) : null}
      </main>
    </>
  );
}
