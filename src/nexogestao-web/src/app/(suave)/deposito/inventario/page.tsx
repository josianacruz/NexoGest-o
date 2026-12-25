"use client";

import { Suspense, useEffect, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useEmpresa } from "../../../_suave/EmpresaContext";
import { SUAVE } from "../../../_suave/tokens";
import { separarNomeEslogan } from "../../../../lib/modulos";
import { baixarBlob } from "../../../../lib/pdfCardapio";
import { gerarFolhaDeContagem, gerarRelatorioDoInventario } from "../../../../lib/pdfInventario";

interface ItemDaFolha {
  id: number;
  produto: string;
  unidade: "un" | "ml" | "g";
  conteudoEmbalagem: number;
  contagem: number | null;
}

interface Folha {
  id: number;
  referencia: string;
  status: "Contagem" | "Conferencia" | "AguardandoAprovacao" | "Fechado" | "Cancelado";
  podeAdministrar: boolean;
  itens: ItemDaFolha[];
}

interface ItemDoRelatorio {
  id: number;
  produto: string;
  unidade: string;
  saldoSistema: number;
  contagem: number | null;
  diferenca: number | null;
  valor: number | null;
  justificativa: string | null;
  contadoPor: string | null;
}

interface Relatorio {
  referencia: string;
  status: Folha["status"];
  abertoPor: string | null;
  contagemEnviadaPor: string | null;
  enviadoParaAprovacaoPor: string | null;
  aprovadoPor: string | null;
  aprovadoEm: string | null;
  divergencias: number;
  faltas: number;
  sobras: number;
  itens: ItemDoRelatorio[];
}

const NOME_STATUS: Record<Folha["status"], string> = {
  Contagem: "Em contagem",
  Conferencia: "Conferência das diferenças",
  AguardandoAprovacao: "Esperando aprovação",
  Fechado: "Fechado",
  Cancelado: "Cancelado",
};
const numero = (v: number | null | undefined) => (v === null || v === undefined ? "-" : (Math.round(v * 100) / 100).toLocaleString("pt-BR"));
const reais = (v: number | null | undefined) => (v === null || v === undefined ? "-" : v.toLocaleString("pt-BR", { style: "currency", currency: "BRL" }));

export default function InventarioPage() {
  return (
    <Suspense>
      <Inventario />
    </Suspense>
  );
}

// Uma tela só para o inventário do mês: a folha de contagem (sem saldo) enquanto conta e, para a dona e a gerente,
// o relatório gerencial com as diferenças, as justificativas e os botões de aprovar.
function Inventario() {
  const { empresa, api } = useEmpresa();
  const id = Number(useSearchParams().get("id"));
  const [folha, setFolha] = useState<Folha | null>(null);
  const [relatorio, setRelatorio] = useState<Relatorio | null>(null);
  const [contagens, setContagens] = useState<Record<number, { fechadas: string; aberta: string }>>({});
  const [justificativas, setJustificativas] = useState<Record<number, string>>({});
  const [erro, setErro] = useState<string | null>(null);
  const [aviso, setAviso] = useState<string | null>(null);
  const [ocupado, setOcupado] = useState(false);
  const [recarregar, setRecarregar] = useState(0);

  useEffect(() => {
    if (!empresa || !id) return;
    let vivo = true;
    (async () => {
      const r = await api(`/deposito/inventarios/${id}/folha`);
      if (!vivo) return;
      if (!r.ok) {
        setErro("Não consegui abrir esse inventário.");
        return;
      }
      const f: Folha = await r.json();
      setFolha(f);
      const iniciais: Record<number, { fechadas: string; aberta: string }> = {};
      for (const i of f.itens) {
        if (i.contagem === null) continue;
        if (i.conteudoEmbalagem > 0) {
          const fechadas = Math.floor(i.contagem / i.conteudoEmbalagem);
          iniciais[i.id] = { fechadas: String(fechadas), aberta: String(Math.round((i.contagem - fechadas * i.conteudoEmbalagem) * 100) / 100) };
        } else iniciais[i.id] = { fechadas: String(i.contagem), aberta: "" };
      }
      setContagens(iniciais);
      if (f.podeAdministrar && f.status !== "Contagem") {
        const rr = await api(`/deposito/inventarios/${id}/relatorio`);
        if (vivo && rr.ok) {
          const rel: Relatorio = await rr.json();
          setRelatorio(rel);
          setJustificativas(Object.fromEntries(rel.itens.map((i) => [i.id, i.justificativa ?? ""])));
        }
      } else setRelatorio(null);
    })().catch(() => vivo && setErro("Sem conexão com o servidor. Tente de novo."));
    return () => {
      vivo = false;
    };
  }, [empresa?.id, id, recarregar]);

  if (!empresa) return null;
  const loja = separarNomeEslogan(empresa.nome).nome;

  // Total contado na unidade do produto: em ml/g, fechadas x conteúdo + o que sobrou na aberta.
  function totalContado(i: ItemDaFolha): number | null {
    const c = contagens[i.id];
    if (!c || (c.fechadas.trim() === "" && c.aberta.trim() === "")) return null;
    const fechadas = Number(c.fechadas.replace(",", ".")) || 0;
    const aberta = Number(c.aberta.replace(",", ".")) || 0;
    return i.conteudoEmbalagem > 0 ? fechadas * i.conteudoEmbalagem + aberta : fechadas;
  }

  async function acao(caminho: string, corpo?: unknown, sucesso?: string) {
    if (ocupado) return false;
    setOcupado(true);
    setErro(null);
    setAviso(null);
    try {
      const r = await api(`/deposito/inventarios/${id}${caminho}`, {
        method: corpo === undefined ? "POST" : "PUT",
        headers: corpo === undefined ? undefined : { "Content-Type": "application/json" },
        body: corpo === undefined ? undefined : JSON.stringify(corpo),
      });
      if (!r.ok) {
        const d = await r.json().catch(() => null);
        setErro(d?.mensagem ?? "Não foi possível fazer isso agora.");
        return false;
      }
      if (sucesso) setAviso(sucesso);
      setRecarregar((n) => n + 1);
      return true;
    } catch {
      setErro("Sem conexão com o servidor. Tente de novo.");
      return false;
    } finally {
      setOcupado(false);
    }
  }

  const salvarContagem = () =>
    acao("/contagem", { itens: (folha?.itens ?? []).map((i) => ({ itemId: i.id, contagem: totalContado(i) })) }, "Contagem salva.");

  async function enviarContagem() {
    if (!(await salvarContagem())) return;
    if (!window.confirm("Enviar a contagem? Depois de enviar, só a dona ou a gerente devolve para recontar.")) return;
    await acao("/enviar-contagem", undefined, "Contagem enviada para a conferência.");
  }

  async function baixarFolha() {
    if (!folha) return;
    baixarBlob(await gerarFolhaDeContagem(loja, folha.referencia, folha.itens.map((i) => ({ produto: i.produto, unidade: i.unidade }))), `folha-de-contagem-${folha.referencia}.pdf`);
  }

  async function baixarRelatorio() {
    if (!relatorio) return;
    const passos = [
      relatorio.abertoPor && `aberto por ${relatorio.abertoPor}`,
      relatorio.contagemEnviadaPor && `contagem enviada por ${relatorio.contagemEnviadaPor}`,
      relatorio.aprovadoPor && `aprovado por ${relatorio.aprovadoPor}`,
    ].filter(Boolean).join(" · ");
    baixarBlob(await gerarRelatorioDoInventario(loja, relatorio.referencia, passos || NOME_STATUS[relatorio.status], relatorio.itens, relatorio.faltas, relatorio.sobras), `inventario-${relatorio.referencia}.pdf`);
  }

  const campo = "min-h-11 w-full rounded-xl border border-slate-200 bg-white px-2 text-sm dark:border-slate-700 dark:bg-white/5";

  return (
    <main className="mx-auto w-full max-w-3xl space-y-4 px-4 py-6 sm:px-6">
      <Link href="/deposito" className={`text-sm ${SUAVE.textoSuave}`}>← Depósito</Link>
      {!folha ? (
        <p className={`text-sm ${SUAVE.textoSuave}`}>{erro ?? "Carregando…"}</p>
      ) : (
        <>
          <header>
            <h1 className="font-serif text-2xl font-semibold tracking-wide">Inventário {folha.referencia}</h1>
            <div className="mt-2 h-px w-10 bg-[#C9A96E]" />
            <p className={`mt-2 text-sm ${SUAVE.textoSuave}`}>{NOME_STATUS[folha.status]}</p>
          </header>

          {erro && <p role="alert" className={`rounded-2xl p-3 text-sm ${SUAVE.seloErro}`}>{erro}</p>}
          {aviso && <p className="rounded-2xl bg-emerald-50 p-3 text-sm text-emerald-900 dark:bg-emerald-400/10 dark:text-emerald-100">{aviso}</p>}

          {folha.status === "Contagem" && (
            <>
              <p className={`text-sm ${SUAVE.textoSuave}`}>Conte o que tem na prateleira e escreva aqui. O que não tem, ponha 0. Você pode salvar e continuar depois.</p>
              <button type="button" onClick={baixarFolha} className={SUAVE.chip}>Baixar a folha em PDF para imprimir</button>
              <ul className={`${SUAVE.cartao} divide-y divide-black/5 dark:divide-white/5`}>
                {folha.itens.map((i) => (
                  <li key={i.id} className="flex flex-wrap items-center gap-2 px-4 py-3">
                    <span className="min-w-0 flex-1">
                      <span className="font-semibold">{i.produto}</span>
                      <span className={`block text-xs ${SUAVE.textoSuave}`}>unidade: {i.unidade}</span>
                    </span>
                    {i.conteudoEmbalagem > 0 ? (
                      <span className="flex gap-2">
                        <label className="w-24 text-xs">
                          {i.unidade === "ml" ? "Garrafas fechadas" : "Sacos fechados"}
                          <input type="number" min={0} inputMode="numeric" value={contagens[i.id]?.fechadas ?? ""} onChange={(e) => setContagens((c) => ({ ...c, [i.id]: { fechadas: e.target.value, aberta: c[i.id]?.aberta ?? "" } }))} className={campo} />
                        </label>
                        <label className="w-24 text-xs">
                          {i.unidade} na aberta
                          <input type="number" min={0} inputMode="decimal" value={contagens[i.id]?.aberta ?? ""} onChange={(e) => setContagens((c) => ({ ...c, [i.id]: { fechadas: c[i.id]?.fechadas ?? "", aberta: e.target.value } }))} className={campo} />
                        </label>
                      </span>
                    ) : (
                      <label className="w-24 text-xs">
                        Contagem ({i.unidade})
                        <input type="number" min={0} inputMode="decimal" value={contagens[i.id]?.fechadas ?? ""} onChange={(e) => setContagens((c) => ({ ...c, [i.id]: { fechadas: e.target.value, aberta: "" } }))} className={campo} />
                      </label>
                    )}
                  </li>
                ))}
              </ul>
              <div className="flex flex-wrap gap-2">
                <button type="button" disabled={ocupado} onClick={salvarContagem} className={SUAVE.chip}>Salvar e continuar depois</button>
                <button type="button" disabled={ocupado} onClick={enviarContagem} className="min-h-11 rounded-2xl bg-violet-700 px-4 text-sm font-semibold text-white disabled:opacity-60">Enviar a contagem</button>
                {folha.podeAdministrar && (
                  <button type="button" disabled={ocupado} onClick={() => window.confirm("Cancelar este inventário? Nada no estoque muda.") && acao("/cancelar", undefined, "Inventário cancelado.")} className={SUAVE.chip}>Cancelar inventário</button>
                )}
              </div>
            </>
          )}

          {folha.status !== "Contagem" && !folha.podeAdministrar && (
            <p className={`text-sm ${SUAVE.textoSuave}`}>A contagem foi enviada. A dona ou a gerente confere as diferenças e aprova.</p>
          )}

          {relatorio && (
            <>
              <div className="grid grid-cols-3 gap-2 text-center text-sm">
                <div className={`${SUAVE.cartao} p-3`}><span className="block text-xs">Diferenças</span><strong>{relatorio.divergencias}</strong></div>
                <div className={`${SUAVE.cartao} p-3`}><span className="block text-xs">Faltou</span><strong className="text-rose-700 dark:text-rose-300">{reais(Math.abs(relatorio.faltas))}</strong></div>
                <div className={`${SUAVE.cartao} p-3`}><span className="block text-xs">Sobrou</span><strong className="text-emerald-700 dark:text-emerald-300">{reais(relatorio.sobras)}</strong></div>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="text-left text-xs">
                      <th className="py-2 pr-2">Produto</th><th className="pr-2">Sistema</th><th className="pr-2">Contado</th><th className="pr-2">Diferença</th><th className="pr-2">Valor</th><th>Justificativa</th>
                    </tr>
                  </thead>
                  <tbody>
                    {relatorio.itens.map((i) => (
                      <tr key={i.id} className="border-t border-black/5 align-top dark:border-white/5">
                        <td className="py-2 pr-2">{i.produto}<span className={`block text-xs ${SUAVE.textoSuave}`}>{i.unidade}{i.contadoPor ? ` · ${i.contadoPor}` : ""}</span></td>
                        <td className="pr-2">{numero(i.saldoSistema)}</td>
                        <td className="pr-2">{numero(i.contagem)}</td>
                        <td className={`pr-2 font-semibold ${(i.diferenca ?? 0) < 0 ? "text-rose-700 dark:text-rose-300" : (i.diferenca ?? 0) > 0 ? "text-emerald-700 dark:text-emerald-300" : ""}`}>
                          {i.diferenca ? `${i.diferenca > 0 ? "+" : ""}${numero(i.diferenca)}` : "0"}
                        </td>
                        <td className="pr-2">{reais(i.valor)}</td>
                        <td className="min-w-40">
                          {relatorio.status === "Conferencia" && i.diferenca ? (
                            <input value={justificativas[i.id] ?? ""} onChange={(e) => setJustificativas((j) => ({ ...j, [i.id]: e.target.value }))} maxLength={200} placeholder="Por que deu diferença?" className={campo} />
                          ) : (
                            i.justificativa ?? ""
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <div className="flex flex-wrap gap-2">
                <button type="button" onClick={baixarRelatorio} className={SUAVE.chip}>Baixar o relatório em PDF</button>
                {relatorio.status === "Conferencia" && (
                  <>
                    <button type="button" disabled={ocupado} onClick={() => acao("/justificativas", { itens: relatorio.itens.filter((i) => i.diferenca).map((i) => ({ itemId: i.id, justificativa: justificativas[i.id] ?? "" })) }, "Justificativas salvas.")} className={SUAVE.chip}>Salvar justificativas</button>
                    <button
                      type="button"
                      disabled={ocupado}
                      onClick={async () => {
                        const itens = relatorio.itens.filter((i) => i.diferenca).map((i) => ({ itemId: i.id, justificativa: justificativas[i.id] ?? "" }));
                        if (itens.length > 0 && !(await acao("/justificativas", { itens }))) return;
                        await acao("/enviar-aprovacao", undefined, "Enviado para aprovação.");
                      }}
                      className="min-h-11 rounded-2xl bg-violet-700 px-4 text-sm font-semibold text-white disabled:opacity-60"
                    >
                      Enviar para aprovação
                    </button>
                  </>
                )}
                {relatorio.status === "AguardandoAprovacao" && (
                  <button type="button" disabled={ocupado} onClick={() => window.confirm("Aprovar e ajustar o estoque com as diferenças? Depois de aprovado, o inventário fecha e não muda mais.") && acao("/aprovar", undefined, "Inventário aprovado: estoque ajustado.")} className="min-h-11 rounded-2xl bg-emerald-600 px-4 text-sm font-semibold text-white disabled:opacity-60">
                    Aprovar e ajustar o estoque
                  </button>
                )}
                {(relatorio.status === "Conferencia" || relatorio.status === "AguardandoAprovacao") && (
                  <>
                    <button type="button" disabled={ocupado} onClick={() => acao("/recontar", undefined, "Devolvido para recontar.")} className={SUAVE.chip}>Devolver para recontar</button>
                    <button type="button" disabled={ocupado} onClick={() => window.confirm("Cancelar este inventário? Nada no estoque muda.") && acao("/cancelar", undefined, "Inventário cancelado.")} className={SUAVE.chip}>Cancelar inventário</button>
                  </>
                )}
              </div>
              {relatorio.status === "Fechado" && (
                <p className={`text-sm ${SUAVE.textoSuave}`}>
                  Aprovado{relatorio.aprovadoPor ? ` por ${relatorio.aprovadoPor}` : ""}{relatorio.aprovadoEm ? ` em ${new Date(relatorio.aprovadoEm).toLocaleString("pt-BR")}` : ""}. Os ajustes estão no histórico de cada produto.
                </p>
              )}
            </>
          )}
        </>
      )}
    </main>
  );
}
