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
  clientes: number;
  fotosBytes: number;
}

interface Monitor {
  agora: string;
  banco: { ok: boolean; ms: number; bytes: number | null; limiteBytes: number };
  servidor: { noRender: boolean; versao: string | null };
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
        setErro("Esta área é só da administradora do sistema.");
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
  const api = velocidade(respostaMs);
  const banco = velocidade(dados?.banco.ms);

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
          {/* 1. Está no ar? */}
          <section className={`${SUAVE.cartao} grid gap-3 p-4`} aria-label="Está no ar">
            <h2 className="font-semibold">Está no ar?</h2>
            <Linha rotulo="Servidor (API)" valor={erro ? "não respondeu" : `no ar · ${respostaMs} ms (${api.texto})`} nivel={erro ? "perigo" : api.nivel} />
            <Linha rotulo="Banco de dados" valor={dados.banco.ok ? `respondendo · ${dados.banco.ms} ms (${banco.texto})` : "fora do ar"} nivel={dados.banco.ok ? banco.nivel : "perigo"} />
            <Linha
              rotulo="Ligado desde"
              valor={`${hora(dados.pedidos.ligadoDesde)} (${haQuantoTempo(dados.pedidos.ligadoDesde, agora)})`}
              nivel={acabouDeAcordar(dados.pedidos.ligadoDesde, agora) ? "atencao" : "ok"}
            />
            {acabouDeAcordar(dados.pedidos.ligadoDesde, agora) && <p className={`text-xs ${SUAVE.textoSuave}`}>O servidor acabou de ligar. No Render grátis ele dorme depois de 15 minutos sem uso, e a primeira pessoa espera cerca de 1 minuto.</p>}
            <p className={`text-xs ${SUAVE.textoFraco}`}>
              Tempo médio dos últimos {dados.pedidos.pedidosMedidos} pedidos: {dados.pedidos.tempoMedioMs ?? "–"} ms · 95% abaixo de {dados.pedidos.tempoP95Ms ?? "–"} ms
              {dados.servidor.versao ? ` · versão ${dados.servidor.versao}` : ""}
            </p>
          </section>

          {/* 2. Erros */}
          <section className={`${SUAVE.cartao} grid gap-2 p-4`} aria-label="Erros recentes">
            <div className="flex items-center justify-between gap-2">
              <h2 className="font-semibold">Erros recentes</h2>
              <span className={`${SUAVE.selo} ${dados.pedidos.errosUltimas24h ? SUAVE.seloErro : SUAVE.seloOk}`}>{dados.pedidos.errosUltimas24h ? `${dados.pedidos.errosUltimas24h} nas últimas 24 h` : "nenhum"}</span>
            </div>
            {dados.pedidos.erros.length === 0 ? (
              <p className={`text-sm ${SUAVE.textoSuave}`}>Nenhum erro desde que o servidor ligou.</p>
            ) : (
              <ul className="grid gap-1.5">
                {dados.pedidos.erros.slice(0, 10).map((e, i) => (
                  <li key={i} className={`rounded-xl p-2 text-xs ${SUAVE.seloNeutro}`}>
                    <span className="font-semibold">{hora(e.quando)}</span> · {e.metodo} {e.rota} · {e.status} · {e.tipo}
                  </li>
                ))}
              </ul>
            )}
            <p className={`text-xs ${SUAVE.textoFraco}`}>A lista fica só na memória do servidor e começa vazia cada vez que ele liga. Não guarda dados de clientes.</p>
          </section>

          {/* 3. Limites grátis */}
          <section className={`${SUAVE.cartao} grid gap-3 p-4`} aria-label="Limites grátis">
            <h2 className="font-semibold">Limites grátis</h2>
            {dados.banco.bytes != null ? (
              <Barra rotulo="Espaço do banco (Neon)" usado={dados.banco.bytes} limite={dados.banco.limiteBytes} texto={`${mb(dados.banco.bytes)} MB de ${mb(dados.banco.limiteBytes)} MB`} />
            ) : (
              <p className={`text-sm ${SUAVE.textoSuave}`}>Espaço do banco: indisponível agora.</p>
            )}
            {dados.neon.consumo ? (
              <>
                <Barra rotulo="Horas de banco ligado no mês (Neon)" usado={dados.neon.consumo.cuHorasUsadas} limite={dados.neon.consumo.cuHorasLimite} texto={`${dados.neon.consumo.cuHorasUsadas.toLocaleString("pt-BR")} de ${dados.neon.consumo.cuHorasLimite} horas`} />
                <Barra rotulo="Dados enviados no mês (Neon)" usado={dados.neon.consumo.transferenciaBytes} limite={dados.neon.consumo.transferenciaLimiteBytes} texto={`${gb(dados.neon.consumo.transferenciaBytes)} GB de ${gb(dados.neon.consumo.transferenciaLimiteBytes)} GB`} />
                <p className={`text-xs ${SUAVE.textoFraco}`}>Se as horas ou os dados enviados passarem do limite, o banco para até o mês seguinte.{dados.neon.consumo.fimDoPeriodo ? ` O mês do Neon recomeça em ${new Date(dados.neon.consumo.fimDoPeriodo).toLocaleDateString("pt-BR")}.` : ""}</p>
              </>
            ) : (
              <p className={`text-xs ${SUAVE.textoSuave}`}>
                {dados.neon.configurado
                  ? "Não consegui ler o consumo do Neon agora. Confira a chave em Neon__ApiKey."
                  : "Horas e dados do Neon: não configurado. Para ver aqui, crie no Neon uma chave de API só deste projeto e coloque no Render as variáveis Neon__ApiKey (a chave) e Neon__ProjetoId (o id do projeto)."}
              </p>
            )}
            <p className={`text-xs ${SUAVE.textoFraco}`}>Render grátis: 750 horas por mês, que dão para 1 servidor ligado o mês todo. Ele dorme depois de 15 minutos sem uso.</p>
          </section>

          {/* 4. Salões */}
          <section className="grid gap-2" aria-label="Uso por empresa">
            <h2 className="px-1 font-semibold">Como cada empresa está usando</h2>
            {dados.empresas.length === 0 && <p className={`${SUAVE.cartao} p-4 text-sm ${SUAVE.textoSuave}`}>Nenhuma empresa ainda.</p>}
            {dados.empresas.map((e) => (
              <article key={e.id} className={`${SUAVE.cartao} grid gap-2 p-4`}>
                <div className="flex items-start justify-between gap-2">
                  <p className="min-w-0 break-words font-semibold">{separarNomeEslogan(e.nome).nome}</p>
                  <span className={`${SUAVE.selo} shrink-0 ${e.ultimoAcesso ? SUAVE.seloInfo : SUAVE.seloNeutro}`}>{haQuantoTempo(e.ultimoAcesso, agora)}</span>
                </div>
                <div className="grid grid-cols-2 gap-2 text-center sm:grid-cols-4">
                  <Numero valor={e.agendamentosHoje} rotulo="agendados hoje" />
                  <Numero valor={e.agendamentosMes} rotulo="no mês" />
                  <Numero valor={e.clientes} rotulo="clientes" />
                  <Numero valor={`${mb(e.fotosBytes)} MB`} rotulo="fotos" />
                </div>
              </article>
            ))}
            <p className={`px-1 text-xs ${SUAVE.textoFraco}`}>Último acesso é a última vez que alguém da empresa entrou ou abriu o app. Agendamentos cancelados não contam.</p>
          </section>
        </>
      )}
    </main>
  );
}

function Linha({ rotulo, valor, nivel }: { rotulo: string; valor: string; nivel: Nivel }) {
  return (
    <div className="flex items-center justify-between gap-2 text-sm">
      <span>{rotulo}</span>
      <span className={`${SUAVE.selo} ${COR_SELO[nivel]} text-right`}>{valor}</span>
    </div>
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

function Numero({ valor, rotulo }: { valor: number | string; rotulo: string }) {
  return (
    <div className={`${SUAVE.seloNeutro} rounded-2xl p-2`}>
      <p className="text-lg font-bold">{valor}</p>
      <p className="text-xs">{rotulo}</p>
    </div>
  );
}
