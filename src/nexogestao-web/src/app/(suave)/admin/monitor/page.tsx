"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { API_URL, apiFetch, textoDoErro } from "../../../../lib/api";
import { separarNomeEslogan } from "../../../../lib/modulos";
import { iniciarAtualizacao } from "../../../../lib/atualizarSozinho";
import { acabouDeAcordar, gb, haQuantoTempo, mb, nivelDoUso, velocidade, type Nivel } from "../../../../lib/monitor";
import { useEmpresa } from "../../../_suave/EmpresaContext";
import { SUAVE } from "../../../_suave/tokens";

interface ErroRegistrado {
  quando: string;
  metodo: string;
  rota: string;
  status: number;
  tipo: string;
}

interface EmpresaMonitor {
  id: number;
  nome: string;
  tipoNegocio: string | null;
  ultimoAcesso: string | null;
  agendamentosHoje: number;
  agendamentosMes: number;
}

interface Monitor {
  agora: string;
  banco: { ok: boolean; ms: number; bytes: number | null; limiteBytes: number };
  servidor: { noRender: boolean; versao: string | null };
  render: { configurado: boolean; consumo: { bandaBytes: number; bandaLimiteBytes: number } | null };
  pedidos: {
    ligadoDesde: string;
    totalPedidos: number;
    totalErros: number;
    errosUltimas24h: number;
    tempoMedioMs: number | null;
    tempoP95Ms: number | null;
    pedidosMedidos: number;
    erros: ErroRegistrado[];
  };
  neon: {
    configurado: boolean;
    consumo: {
      cuHorasUsadas: number;
      cuHorasLimite: number;
      horasAcordado: number;
      transferenciaBytes: number;
      transferenciaLimiteBytes: number;
      fimDoPeriodo: string | null;
      plano: string;
    } | null;
  };
  empresas: EmpresaMonitor[];
}

const COR_SELO: Record<Nivel, string> = { ok: SUAVE.seloOk, atencao: SUAVE.seloAviso, perigo: SUAVE.seloErro };
const COR_BARRA: Record<Nivel, string> = { ok: "bg-emerald-500", atencao: "bg-amber-500", perigo: "bg-rose-500" };
const hora = (iso: string) => new Date(iso).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });

// Monitor da administradora máster: o sistema está no ar? Está rápido? Deu erro? Como cada salão está usando?
// Quanto falta para os limites grátis? Se atualiza sozinho a cada minuto com a tela à vista.
export default function MonitorPage() {
  const { ehAdmin, carregando } = useEmpresa();
  const [dados, setDados] = useState<Monitor | null>(null);
  const [respostaMs, setRespostaMs] = useState<number | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [buscando, setBuscando] = useState(false);
  const [conferidoEm, setConferidoEm] = useState<Date | null>(null);

  const carregar = useCallback(async () => {
    setBuscando(true);
    const inicio = performance.now();
    try {
      const res = await apiFetch(`${API_URL}/api/admin/monitor`, { headers: { Authorization: `Bearer ${localStorage.getItem("nexo_token") ?? ""}` }, cache: "no-store" }, { timeoutMs: 90_000, tentativas: 1 });
      if (res.status === 403) {
        setErro("Esta área é só da administradora, com o código do app autenticador ligado. Se for você, ligue em Configurações > Segurança da conta (endereço /seguranca) e entre de novo.");
        return;
      }
      if (!res.ok) {
        setErro(`A API respondeu com erro (${res.status}). Tente de novo em alguns segundos.`);
        return;
      }
      setDados(await res.json());
      setRespostaMs(Math.round(performance.now() - inicio));
      setErro(null);
    } catch (e) {
      setErro(textoDoErro(e, "A API não respondeu.") + " No plano grátis ela pode levar cerca de 1 minuto para acordar.");
    } finally {
      setConferidoEm(new Date());
      setBuscando(false);
    }
  }, []);

  useEffect(() => {
    if (!ehAdmin) return;
    carregar();
    return iniciarAtualizacao(carregar);
  }, [ehAdmin, carregar]);

  if (carregando) return null;
  if (!ehAdmin) {
    return (
      <main className="mx-auto w-full max-w-3xl px-4 py-10 sm:px-6">
        <p className={`${SUAVE.cartao} p-5 text-sm ${SUAVE.textoSuave}`}>Esta área é só da administradora do sistema.</p>
      </main>
    );
  }

  const agora = dados ? new Date(dados.agora) : new Date();
  const noAr = !erro && !!dados?.banco.ok;
  const lento = velocidade(respostaMs).nivel !== "ok" || velocidade(dados?.banco.ms).nivel !== "ok";

  return (
    <main className="mx-auto w-full max-w-3xl space-y-4 px-4 py-6 sm:px-6">
      <div className="flex flex-wrap items-end justify-between gap-2">
        <div>
          <Link href="/admin" className={`text-sm ${SUAVE.textoFraco}`}>
            ← Administração
          </Link>
          <h1 className="text-2xl font-bold tracking-tight">Monitor</h1>
          <p className={`text-sm ${SUAVE.textoSuave}`}>{conferidoEm ? `Conferido às ${conferidoEm.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" })}. Atualiza sozinho a cada minuto.` : "Conferindo…"}</p>
        </div>
        <button type="button" onClick={carregar} disabled={buscando} className={SUAVE.botaoSecundario}>
          {buscando ? "Conferindo…" : "Atualizar"}
        </button>
      </div>

      {erro && (
        <p role="alert" className={`rounded-2xl p-3 text-sm ${SUAVE.seloErro}`}>
          🔴 {erro}
        </p>
      )}

      {dados && (
        <>
          {/* 1. O sistema está no ar? */}
          <section className={`${SUAVE.cartao} grid gap-2 p-4`} aria-label="Sistema">
            <div className="flex items-center justify-between gap-2">
              <h2 className="font-semibold">Sistema</h2>
              <Sinal nivel={noAr ? (lento ? "atencao" : "ok") : "perigo"} texto={noAr ? (lento ? "No ar, mas lento" : "No ar") : "Fora do ar"} />
            </div>
            <p className={`text-sm ${SUAVE.textoSuave}`}>
              Servidor {erro ? "não respondeu" : `respondeu em ${respostaMs} ms`} · banco {dados.banco.ok ? `em ${dados.banco.ms} ms` : "fora do ar"} · {dados.pedidos.errosUltimas24h ? `${dados.pedidos.errosUltimas24h} erro(s) nas últimas 24 h` : "nenhum erro"}
            </p>
            {acabouDeAcordar(dados.pedidos.ligadoDesde, agora) && <p className={`text-xs ${SUAVE.textoFraco}`}>O servidor acabou de acordar. No plano grátis ele dorme depois de 15 minutos sem uso.</p>}
            {dados.pedidos.erros.length > 0 && (
              <details className="text-xs">
                <summary className={`cursor-pointer ${SUAVE.textoSuave}`}>Ver os últimos erros</summary>
                <ul className="mt-1 grid gap-1">
                  {dados.pedidos.erros.slice(0, 10).map((e, i) => (
                    <li key={i} className={`rounded-xl p-2 ${SUAVE.seloNeutro}`}>
                      {hora(e.quando)} · {e.metodo} {e.rota} · {e.status} · {e.tipo}
                    </li>
                  ))}
                </ul>
              </details>
            )}
          </section>

          {/* 2. Neon (banco) */}
          <section className={`${SUAVE.cartao} grid gap-3 p-4`} aria-label="Neon">
            <h2 className="font-semibold">Neon (banco de dados)</h2>
            {dados.neon.consumo && <Barra rotulo="Horas usadas no mês" usado={dados.neon.consumo.cuHorasUsadas} limite={dados.neon.consumo.cuHorasLimite} texto={`${dados.neon.consumo.cuHorasUsadas.toLocaleString("pt-BR")} de ${dados.neon.consumo.cuHorasLimite} h`} />}
            {dados.banco.bytes != null && <Barra rotulo="Espaço usado" usado={dados.banco.bytes} limite={dados.banco.limiteBytes} texto={`${mb(dados.banco.bytes)} MB de ${mb(dados.banco.limiteBytes)} MB`} />}
            {dados.neon.consumo && <Barra rotulo="Dados enviados no mês" usado={dados.neon.consumo.transferenciaBytes} limite={dados.neon.consumo.transferenciaLimiteBytes} texto={`${gb(dados.neon.consumo.transferenciaBytes)} de ${gb(dados.neon.consumo.transferenciaLimiteBytes)} GB`} />}
            {!dados.neon.consumo && <p className={`text-xs ${SUAVE.textoSuave}`}>{dados.neon.configurado ? "Não consegui ler as horas do Neon agora. Confira a chave em Neon__ApiKey no Render." : "Para ver as horas do mês, coloque no Render as variáveis Neon__ApiKey e Neon__ProjetoId."}</p>}
            <p className={`text-xs ${SUAVE.textoFraco}`}>Se as horas ou os dados enviados passarem do limite, o banco para até o mês seguinte.</p>
          </section>

          {/* 3. Render (servidor) */}
          <section className={`${SUAVE.cartao} grid gap-3 p-4`} aria-label="Render">
            <h2 className="font-semibold">Render (servidor)</h2>
            {dados.render.consumo ? (
              <Barra rotulo="Dados enviados no mês" usado={dados.render.consumo.bandaBytes} limite={dados.render.consumo.bandaLimiteBytes} texto={`${gb(dados.render.consumo.bandaBytes)} de ${gb(dados.render.consumo.bandaLimiteBytes)} GB`} />
            ) : (
              <p className={`text-xs ${SUAVE.textoSuave}`}>{dados.render.configurado ? "Não consegui ler o consumo do Render agora. Confira a chave em Render__ApiKey." : "Para ver os dados enviados no mês, coloque no Render as variáveis Render__ApiKey e Render__ServicoId."}</p>
            )}
            <p className={`text-xs ${SUAVE.textoFraco}`}>Horas: o Render não mostra pela API, mas com 1 servidor grátis elas não acabam (são 750 h e o mês tem no máximo 744 h). Os dados enviados têm limite de 5 GB; sem cartão cadastrado, ao passar disso o servidor para até o mês seguinte.</p>
          </section>

          {/* 4. Salões */}
          <section className={`${SUAVE.cartao} grid gap-2 p-4`} aria-label="Uso por empresa">
            <h2 className="font-semibold">Empresas</h2>
            {dados.empresas.length === 0 && <p className={`text-sm ${SUAVE.textoSuave}`}>Nenhuma empresa ainda.</p>}
            <ul className="grid gap-1.5">
              {dados.empresas.map((e) => (
                <li key={e.id} className="flex flex-wrap items-baseline justify-between gap-x-3 border-b border-slate-100 pb-1.5 text-sm last:border-0 dark:border-slate-700">
                  <span className="min-w-0 break-words font-medium">{separarNomeEslogan(e.nome).nome}</span>
                  <span className={`text-xs ${SUAVE.textoSuave}`}>
                    entrou {haQuantoTempo(e.ultimoAcesso, agora)} · {e.agendamentosHoje} hoje · {e.agendamentosMes} no mês
                  </span>
                </li>
              ))}
            </ul>
          </section>
        </>
      )}
    </main>
  );
}

function Sinal({ nivel, texto }: { nivel: Nivel; texto: string }) {
  const bolinha = nivel === "ok" ? "🟢" : nivel === "atencao" ? "🟡" : "🔴";
  return (
    <span className={`${SUAVE.selo} ${COR_SELO[nivel]}`}>
      {bolinha} {texto}
    </span>
  );
}

function Barra({ rotulo, usado, limite, texto }: { rotulo: string; usado: number; limite: number; texto: string }) {
  const { pct, nivel } = nivelDoUso(usado, limite);
  return (
    <div>
      <div className="mb-1 flex flex-wrap justify-between gap-x-2 text-sm">
        <span>{rotulo}</span>
        <span className="font-semibold">
          {texto} ({pct.toFixed(0)}%)
        </span>
      </div>
      <div className="h-3 w-full overflow-hidden rounded-full bg-slate-200 dark:bg-slate-700" role="progressbar" aria-valuenow={Math.round(pct)} aria-valuemin={0} aria-valuemax={100} aria-label={rotulo}>
        <div className={`h-full ${COR_BARRA[nivel]}`} style={{ width: `${pct}%` }} />
      </div>
    </div>
  );
}
