"use client";
import { mostrarTelefone } from "../../../../lib/telefone";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { combinaComBusca } from "../../../../lib/buscaDeLoja";
import { API_URL, apiFetch, textoDoErro } from "../../../../lib/api";
import { iniciarAtualizacao } from "../../../../lib/atualizarSozinho";
import { haQuantoTempo } from "../../../../lib/monitor";
import {
  NOME_DO_ACESSO,
  filtrarAcessos,
  ondeFoiOAcesso,
  filtrarContas,
  linkBoasVindas,
  situacaoDaConta,
  taxaDeCadastro,
  textoEntradas,
  type Acessos,
  type FiltroNovos,
  type LojaDaConta,
  type NovosClientes,
  type TipoDeAcesso,
} from "../../../../lib/novosClientes";
import { situacaoParaAdmin } from "../../../../lib/testeGratis";
import { useEmpresa } from "../../../_suave/EmpresaContext";
import { SUAVE } from "../../../_suave/tokens";

const dataHora = (iso: string | null) =>
  iso ? new Date(iso).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", year: "2-digit", hour: "2-digit", minute: "2-digit", timeZone: "America/Sao_Paulo" }) : "—";

const COR_TOM = { ok: SUAVE.seloOk, aviso: SUAVE.seloAviso, neutro: SUAVE.seloNeutro } as const;

// Novos clientes (só a administradora): quem se cadastrou, com qual loja, se está usando, e o registro de cada
// entrada no sistema. Atualiza sozinho a cada minuto com a tela à vista.
export default function NovosClientesPage() {
  const { ehAdmin, carregando } = useEmpresa();
  const [aba, setAba] = useState<"cadastros" | "acessos">("cadastros");
  const [dados, setDados] = useState<NovosClientes | null>(null);
  const [acessos, setAcessos] = useState<Acessos | null>(null);
  const [filtro, setFiltro] = useState<FiltroNovos>("todos");
  const [tipoAcesso, setTipoAcesso] = useState<TipoDeAcesso | "todos">("todos");
  const [erro, setErro] = useState<string | null>(null);
  const [buscando, setBuscando] = useState(false);
  const [busca, setBusca] = useState("");

  const carregar = useCallback(async () => {
    setBuscando(true);
    const cabecalho = { headers: { Authorization: `Bearer ${localStorage.getItem("nexo_token") ?? ""}` }, cache: "no-store" as const };
    try {
      const [rc, ra] = await Promise.all([
        apiFetch(`${API_URL}/api/admin/novos-clientes`, cabecalho, { timeoutMs: 90_000, tentativas: 1 }),
        apiFetch(`${API_URL}/api/admin/acessos?dias=30`, cabecalho, { timeoutMs: 90_000, tentativas: 1 }),
      ]);
      if (rc.status === 403 || ra.status === 403) {
        setErro("Esta área é só da administradora, com o código do app autenticador ligado. Se for você, ligue em Configurações > Segurança da conta (endereço /seguranca) e entre de novo.");
        return;
      }
      if (!rc.ok || !ra.ok) {
        setErro(`O servidor respondeu com erro (${rc.ok ? ra.status : rc.status}). Tente de novo em alguns segundos.`);
        return;
      }
      setDados(await rc.json());
      setAcessos(await ra.json());
      setErro(null);
    } catch (e) {
      setErro(textoDoErro(e, "O servidor não respondeu.") + " No plano grátis ele pode levar cerca de 1 minuto para acordar.");
    } finally {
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
  const contas = (dados ? filtrarContas(dados.contas, filtro, agora) : []).filter((c) => combinaComBusca(busca, [c.nome, c.email, c.telefone, c.whatsApp, ...c.lojas.map((l) => l.nome)]));
  // A segurança da conta da administradora também importa: as entradas dela aparecem, marcadas com "(você)".
  const registros = acessos ? filtrarAcessos(acessos.registros, tipoAcesso, true) : [];
  const taxa = acessos ? taxaDeCadastro(acessos.abriramCadastro.periodo, acessos.contasCriadas.periodo) : null;

  return (
    <main className="mx-auto w-full max-w-3xl space-y-4 px-4 py-6 sm:px-6">
      <div className="flex flex-wrap items-end justify-between gap-2">
        <div>
          <Link href="/admin" className={`text-sm ${SUAVE.textoFraco}`}>
            ← Administração
          </Link>
          <h1 className="text-2xl font-bold tracking-tight">Novos clientes</h1>
          <p className={`text-sm ${SUAVE.textoSuave}`}>Quem se cadastrou, com qual loja, e cada entrada no sistema. Atualiza sozinho a cada minuto.</p>
        </div>
        <button type="button" onClick={carregar} disabled={buscando} className={SUAVE.botaoSecundario}>
          {buscando ? "Atualizando…" : "Atualizar"}
        </button>
      </div>

      {erro && (
        <p role="alert" className={`rounded-2xl p-3 text-sm ${SUAVE.seloErro}`}>
          {erro}
        </p>
      )}

      {dados && acessos && (
        <>
          <section className="grid grid-cols-2 gap-2 sm:grid-cols-4" aria-label="Resumo">
            <Numero rotulo="Abriram o cadastro hoje" valor={acessos.abriramCadastro.hoje} />
            <Numero rotulo="Lojas novas hoje" valor={acessos.lojasCadastradas.hoje} />
            <Numero rotulo="Lojas em 7 dias" valor={dados.ultimos7Dias} />
            <Numero rotulo="Entradas hoje" valor={acessos.entradas.hoje} />
          </section>
          <p className={`text-xs ${SUAVE.textoFraco}`}>
            Nos últimos 30 dias: {acessos.abriramCadastro.periodo} abriram o cadastro, {acessos.contasCriadas.periodo} criaram conta
            {taxa !== null ? ` (${taxa}%)` : ""} e {acessos.lojasCadastradas.periodo} cadastraram a loja. Quem só abre a tela não é identificado.
          </p>

          <div role="tablist" aria-label="Ver" className="flex gap-2">
            <Aba ativa={aba === "cadastros"} onClick={() => setAba("cadastros")}>
              Cadastros ({dados.total})
            </Aba>
            <Aba ativa={aba === "acessos"} onClick={() => setAba("acessos")}>
              Acessos ({acessos.entradas.periodo})
            </Aba>
          </div>

          {aba === "cadastros" ? (
            <section className="grid gap-2" aria-label="Cadastros">
              <div className="flex flex-wrap gap-2">
                <Filtro ativo={filtro === "todos"} onClick={() => setFiltro("todos")}>Todos</Filtro>
                <Filtro ativo={filtro === "online"} onClick={() => setFiltro("online")}>Online agora ({dados.onlineAgora ?? 0})</Filtro>
                <Filtro ativo={filtro === "semana"} onClick={() => setFiltro("semana")}>Últimos 7 dias</Filtro>
                <Filtro ativo={filtro === "semLoja"} onClick={() => setFiltro("semLoja")}>Sem loja ({dados.semLoja})</Filtro>
              </div>
              <label htmlFor="busca-cadastro" className="sr-only">
                Procurar loja ou pessoa
              </label>
              <input id="busca-cadastro" type="search" className={SUAVE.campo} value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Procurar pelo nome da loja, da pessoa, e-mail ou telefone" autoComplete="off" />
              {contas.length === 0 && (
                <p className={`${SUAVE.cartao} p-4 text-sm ${SUAVE.textoSuave}`}>{busca.trim() ? "Ninguém com esse nome." : filtro === "online" ? "Ninguém com o sistema aberto agora." : "Nenhum cadastro aqui ainda."}</p>
              )}
              {filtro === "online" && <p className={`text-xs ${SUAVE.textoFraco}`}>Online é quem está com o sistema aberto nos últimos 5 minutos. A lista se atualiza sozinha a cada minuto.</p>}
              {contas.map((c, i) => {
                const situacao = situacaoDaConta(c, agora);
                const zap = linkBoasVindas(c);
                return (
                  <article key={`${c.email}-${i}`} className={`${SUAVE.cartao} grid gap-1.5 p-4 text-sm`}>
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="break-words font-semibold">{c.lojas[0]?.nome ?? "Sem loja"}</p>
                        <p className={`text-xs ${SUAVE.textoSuave}`}>{c.lojas[0]?.ramo ?? "Ainda não escolheu o ramo"}{c.lojas.length > 1 ? ` · +${c.lojas.length - 1} loja(s)` : ""}</p>
                      </div>
                      <span className={`${SUAVE.selo} ${COR_TOM[situacao.tom]}`}>{situacao.texto}</span>
                    </div>
                    <p className="break-words">
                      {c.nome ? <span className="font-medium">{c.nome} · </span> : null}
                      {c.email ?? "—"}
                    </p>
                    <p className={`text-xs ${SUAVE.textoSuave}`}>
                      Cadastrou em {dataHora(c.cadastroEm)} · entrou {haQuantoTempo(c.ultimoAcesso, agora)} · {textoEntradas(c.entradas)}
                      {c.entradasUltimos7Dias > 0 ? ` (${c.entradasUltimos7Dias} nesta semana)` : ""}
                    </p>
                    {c.lojas.map((l) => (
                      <AcessoDaLoja key={l.id} loja={l} aoMudar={carregar} />
                    ))}
                    {c.telefone && (
                      <p className="flex flex-wrap items-center gap-2">
                        <span className={`text-xs ${SUAVE.textoSuave}`}>{mostrarTelefone(c.telefone)}</span>
                        {zap && (
                          <a href={zap} target="_blank" rel="noopener noreferrer" className={`${SUAVE.botaoSecundario} !min-h-0 !py-1.5 text-xs`}>
                            Chamar no WhatsApp
                          </a>
                        )}
                      </p>
                    )}
                  </article>
                );
              })}
            </section>
          ) : (
            <section className="grid gap-2" aria-label="Acessos">
              <div className="flex flex-wrap gap-2">
                <Filtro ativo={tipoAcesso === "todos"} onClick={() => setTipoAcesso("todos")}>Tudo</Filtro>
                <Filtro ativo={tipoAcesso === "Login"} onClick={() => setTipoAcesso("Login")}>Entradas</Filtro>
                <Filtro ativo={tipoAcesso === "ContaCriada"} onClick={() => setTipoAcesso("ContaCriada")}>Contas criadas</Filtro>
                <Filtro ativo={tipoAcesso === "LojaCadastrada"} onClick={() => setTipoAcesso("LojaCadastrada")}>Lojas cadastradas</Filtro>
                <Filtro ativo={tipoAcesso === "AcessoSuspeito"} onClick={() => setTipoAcesso("AcessoSuspeito")}>
                  Suspeitos{acessos.acessosSuspeitos?.periodo ? ` (${acessos.acessosSuspeitos.periodo})` : ""}
                </Filtro>
              </div>
              <p className={`text-xs ${SUAVE.textoSuave}`}>Cidade e estado são aproximados: em internet de celular, às vezes aparece a cidade da operadora.</p>
              {registros.length === 0 && <p className={`${SUAVE.cartao} p-4 text-sm ${SUAVE.textoSuave}`}>Nenhum registro nos últimos 30 dias. Os registros começam a contar a partir desta versão.</p>}
              <ul className={`${SUAVE.cartao} divide-y divide-slate-100 dark:divide-slate-700`}>
                {registros.map((r) => (
                  <li key={r.id} className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5 px-4 py-2.5 text-sm">
                    <span className="min-w-0 break-words">
                      <span className="font-medium">{NOME_DO_ACESSO[r.tipo]}</span>
                      {" · "}
                      {r.nome ? `${r.nome} · ` : ""}
                      {r.email ?? "—"}
                      {r.empresaNome ? <span className={SUAVE.textoSuave}> · {r.empresaNome}</span> : null}
                      {r.ehAdministradora ? <span className={SUAVE.textoSuave}> (você)</span> : null}
                      {ondeFoiOAcesso(r) ? <span className={`block text-xs ${r.tipo === "AcessoSuspeito" ? "text-rose-600 dark:text-rose-300" : SUAVE.textoSuave}`}>{ondeFoiOAcesso(r)}</span> : null}
                    </span>
                    <span className={`text-xs ${SUAVE.textoSuave}`}>{dataHora(r.data)}</span>
                  </li>
                ))}
              </ul>
            </section>
          )}
        </>
      )}
    </main>
  );
}

function Numero({ rotulo, valor }: { rotulo: string; valor: number }) {
  return (
    <div className={`${SUAVE.cartao} p-3`}>
      <p className="text-2xl font-bold">{valor}</p>
      <p className={`text-xs ${SUAVE.textoSuave}`}>{rotulo}</p>
    </div>
  );
}

function Aba({ ativa, onClick, children }: { ativa: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button type="button" role="tab" aria-selected={ativa} onClick={onClick} className={ativa ? SUAVE.botaoPrimario : SUAVE.botaoSecundario}>
      {children}
    </button>
  );
}

function Filtro({ ativo, onClick, children }: { ativo: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button type="button" aria-pressed={ativo} onClick={onClick} className={`rounded-full border px-3 py-1.5 text-xs font-semibold ${ativo ? "border-violet-300 bg-violet-100 text-violet-900 dark:border-violet-300/40 dark:bg-violet-300/20 dark:text-violet-100" : "border-slate-200 bg-white text-slate-700 dark:border-slate-600 dark:bg-slate-800 dark:text-slate-200"}`}>
      {children}
    </button>
  );
}

// Teste grátis de uma loja: situação e os botões Prorrogar, Bloquear agora e Liberar (conta paga).
function AcessoDaLoja({ loja, aoMudar }: { loja: LojaDaConta; aoMudar: () => void }) {
  const [dias, setDias] = useState(7);
  const [salvando, setSalvando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const s = situacaoParaAdmin(loja.situacao, loja.diasRestantes);

  // "Pausar a loja" explica o que acontece antes de confirmar (antes era só um aviso rápido do navegador).
  const [confirmandoPausa, setConfirmandoPausa] = useState(false);

  async function mudar(acao: "prorrogar" | "bloquear" | "liberar") {
    if (salvando) return;
    setConfirmandoPausa(false);
    setSalvando(true);
    setErro(null);
    try {
      const r = await apiFetch(`${API_URL}/api/admin/empresas/${loja.id}/acesso`, {
        method: "PUT",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${localStorage.getItem("nexo_token") ?? ""}` },
        body: JSON.stringify({ acao, dias: acao === "prorrogar" ? dias : null }),
      });
      if (!r.ok) {
        const corpo = await r.json().catch(() => null);
        setErro(corpo?.mensagem ?? "Não consegui mudar o acesso. Tente de novo.");
        return;
      }
      aoMudar();
    } catch (e) {
      setErro(textoDoErro(e, "Não consegui falar com o servidor."));
    } finally {
      setSalvando(false);
    }
  }

  return (
    <div className="grid gap-2 rounded-2xl border border-slate-200 p-3 dark:border-slate-700">
      <p className="flex flex-wrap items-center gap-2">
        <span className="font-medium">{loja.nome}</span>
        <span className={`${SUAVE.selo} ${COR_TOM[s.tom]}`}>{s.texto}</span>
      </p>
      <div className="flex flex-wrap items-center gap-2">
        <select aria-label="Dias para prorrogar" className={`${SUAVE.campo} !w-auto !py-1.5`} value={dias} onChange={(e) => setDias(Number(e.target.value))} disabled={salvando}>
          {[3, 7, 15, 30].map((d) => (
            <option key={d} value={d}>
              {d} dias
            </option>
          ))}
        </select>
        <button type="button" onClick={() => mudar("prorrogar")} disabled={salvando} className={`${SUAVE.botaoSecundario} !min-h-0 !py-1.5 text-xs`}>
          Prorrogar
        </button>
        {loja.situacao !== "Bloqueada" && (
          <button type="button" onClick={() => setConfirmandoPausa(true)} disabled={salvando || confirmandoPausa} className={`${SUAVE.botaoSecundario} !min-h-0 !py-1.5 text-xs`}>
            Pausar a loja
          </button>
        )}
        {loja.situacao !== "Liberada" && (
          <button type="button" onClick={() => mudar("liberar")} disabled={salvando} className={`${SUAVE.botaoSecundario} !min-h-0 !py-1.5 text-xs`}>
            Liberar (conta paga)
          </button>
        )}
      </div>
      {confirmandoPausa && (
        <div role="alertdialog" aria-label={`Pausar ${loja.nome}?`} className={`grid gap-2 rounded-xl p-3 text-sm ${SUAVE.seloAviso}`}>
          <p className="font-semibold">Pausar {loja.nome} agora? O que acontece:</p>
          <ul className="list-disc space-y-1 pl-5">
            <li>Quem é da loja entra e vê só a tela de como contratar. Não consegue usar o sistema.</li>
            <li>O link de agendamento e de pedidos dos clientes dela para de aceitar pedidos novos.</li>
            <li>Nada é apagado. Para voltar, toque em Prorrogar ou em Liberar.</li>
          </ul>
          <div className="flex flex-wrap gap-2">
            <button type="button" onClick={() => setConfirmandoPausa(false)} className={`${SUAVE.botaoSecundario} !min-h-0 !py-1.5 text-xs`}>
              Cancelar
            </button>
            <button type="button" onClick={() => mudar("bloquear")} disabled={salvando} className={`${SUAVE.botaoPrimario} !min-h-0 !py-1.5 text-xs`}>
              {salvando ? "Pausando…" : "Sim, pausar a loja"}
            </button>
          </div>
        </div>
      )}
      {erro && (
        <p role="alert" className={`rounded-xl p-2 text-xs ${SUAVE.seloErro}`}>
          {erro}
        </p>
      )}
    </div>
  );
}
