"use client";
import PorQueDesligado from "../../_components/PorQueDesligado";
import { motivoDoNome } from "../../../lib/motivoDesligado";

import { combina } from "../../../lib/buscaRapida";
import { useCallback, useEffect, useMemo, useState } from "react";
import { MODULO_INDISPONIVEL_MSG, moduloIndisponivel, textoDoErro } from "../../../lib/api";
import { apagarRascunho, lerRascunho, useRascunho } from "../../../lib/rascunho";
import {
  abrirWhatsApp,
  mensagemAgradecerCompra,
  mensagemCobrancaVencida,
  mensagemCobrarFiado,
  mensagemLembreteVencimento,
  mensagemLinkAgendamento,
  mensagemPromocaoPadrao,
} from "../../../lib/whatsapp";
import { avisarPagamento } from "../../../lib/pagamentoOk";
import AgendamentoRapido, { type ClienteResumo } from "../../_suave/AgendamentoRapido";
import { useEmpresa } from "../../_suave/EmpresaContext";
import { avisoAoApagarCliente } from "../../../lib/textosDoRamo";
import Folha from "../../_suave/Folha";
import { SUAVE, brl } from "../../_suave/tokens";
import { formatarAniversario, normalizarAniversario } from "../../../lib/mensagensSalao";
import { erroDocumento, filtrarNomeDePessoa, mascaraDocumento, mascaraTelefone, soDigitos } from "../../../lib/campos";

interface Cliente {
  id: number;
  nome: string;
  telefone?: string | null;
  email?: string | null;
  documento?: string | null;
  saldoDevedor?: number | null;
  totalPendente: number;
  totalVencido: number;
  proximoVencimento?: string | null;
  aniversarioDia?: number | null;
  aniversarioMes?: number | null;
  limiteFiado?: number | null;
}

interface ContaReceber {
  id: number;
  vendaId: number;
  valorOriginal: number;
  valorPendente: number;
  dataVencimento: string;
  dataPagamento?: string | null;
  status: "PENDENTE" | "VENCIDO" | "PAGO";
}

const formVazio = { nome: "", telefone: "", email: "", documento: "", aniversario: "" };

const dataBr = (iso: string) => new Date(iso).toLocaleDateString("pt-BR", { timeZone: "UTC" });

async function mensagemDeErro(res: Response, padrao: string) {
  const d = await res.json().catch(() => null);
  return d?.mensagem ?? padrao;
}

// Clientes em cartões: o que mais se faz (agendar, chamar no WhatsApp, ver o que deve) fica a um toque.
export default function ClientesPage() {
  const { empresa, api } = useEmpresa();
  const [clientes, setClientes] = useState<Cliente[]>([]);
  const [carregando, setCarregando] = useState(true);
  const [busca, setBusca] = useState("");
  const [erroGeral, setErroGeral] = useState<string | null>(null);

  const [formAberto, setFormAberto] = useState<"novo" | Cliente | null>(null);
  const [form, setForm] = useState(formVazio);
  const [erroForm, setErroForm] = useState<string | null>(null);
  const [salvando, setSalvando] = useState(false);
  const [confirmarExcluir, setConfirmarExcluir] = useState(false);

  const [zapDe, setZapDe] = useState<Cliente | null>(null);
  const [promocao, setPromocao] = useState<string | null>(null);
  const [avisoZap, setAvisoZap] = useState<string | null>(null);

  const [contasDe, setContasDe] = useState<Cliente | null>(null);
  const [contas, setContas] = useState<ContaReceber[]>([]);
  const [carregandoContas, setCarregandoContas] = useState(false);
  const [erroContas, setErroContas] = useState<string | null>(null);

  const [agendarPara, setAgendarPara] = useState<ClienteResumo | null>(null);
  const [agendarAberto, setAgendarAberto] = useState(false);

  const temAgenda = !!empresa?.modulos.includes("Agenda");
  // Cada botão só aparece no negócio que tem o módulo dele (salão sem Cobranças não vê "Cobrar o que deve").
  const temCobrancas = !!empresa?.modulos.includes("Cobrancas");
  const temVendas = !!empresa?.modulos.includes("Vendas");
  // Limite de fiado: no depósito, a dona e a gerente põem um teto por cliente.
  const podeLimite = !!empresa?.modulos.includes("Deposito") && ["Dono", "Gerente", "Admin"].includes(empresa?.papel ?? "");
  async function mudarLimite(c: Cliente) {
    const atual = c.limiteFiado ? String(c.limiteFiado).replace(".", ",") : "";
    const texto = window.prompt(`Limite de fiado de ${c.nome} (R$). Deixe vazio para não ter limite.`, atual);
    if (texto === null) return;
    const valor = Number(texto.replace(/\./g, "").replace(",", ".")) || 0;
    const r = await api(`/clientes/${c.id}/limite-fiado`, { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ limite: valor > 0 ? valor : null }) }).catch(() => null);
    if (r?.ok) setClientes((lista) => lista.map((x) => (x.id === c.id ? { ...x, limiteFiado: valor > 0 ? valor : null } : x)));
    else window.alert("Não consegui salvar o limite. Tente de novo.");
  }
  // Aniversário (para a lista de aniversariantes do Marketing) só no salão.
  const ehSalao = empresa?.tipoNegocio === "Beleza";

  const carregar = useCallback(async () => {
    try {
      const res = await api("/clientes");
      if (moduloIndisponivel(res)) {
        setErroGeral(MODULO_INDISPONIVEL_MSG);
      } else if (res.ok) {
        setClientes(await res.json());
        setErroGeral(null);
      } else {
        setErroGeral("Não consegui carregar os clientes. Tente de novo.");
      }
    } catch (e) {
      setErroGeral(textoDoErro(e, "Não consegui carregar os clientes."));
    } finally {
      setCarregando(false);
    }
  }, [api]);

  useEffect(() => {
    if (empresa) carregar();
  }, [empresa?.id]);

  const filtrados = useMemo(() => {
    return clientes.filter((c) => combina(busca, [c.nome, c.telefone, c.email, c.documento]));
  }, [clientes, busca]);

  // Rascunho automático: se o celular fechar o app no meio do cadastro, o que foi digitado volta ao reabrir.
  const [recuperado, setRecuperado] = useState(false);
  const chaveRascunho = formAberto === "novo" || formAberto === null ? "cliente-novo" : `cliente-${formAberto.id}`;
  useRascunho(chaveRascunho, form, formAberto !== null, (f) => formAberto === "novo" && !f.nome.trim() && !f.telefone.trim() && !f.email.trim() && !(f.documento ?? "").trim());

  const dosDados = (c: Cliente) => ({ nome: c.nome, telefone: c.telefone ?? "", email: c.email ?? "", documento: mascaraDocumento(c.documento ?? ""), aniversario: formatarAniversario(c.aniversarioDia, c.aniversarioMes) });

  function abrirForm(c: "novo" | Cliente) {
    setErroForm(null);
    const r = lerRascunho<typeof formVazio>(c === "novo" ? "cliente-novo" : `cliente-${c.id}`);
    setForm(r ?? (c === "novo" ? formVazio : dosDados(c)));
    setRecuperado(!!r);
    setConfirmarExcluir(false);
    setFormAberto(c);
  }

  // Excluir: a cliente some da lista, mas vendas, horários e contas dela continuam no histórico.
  async function excluir() {
    if (salvando || !formAberto || formAberto === "novo") return;
    setSalvando(true);
    setErroForm(null);
    try {
      const res = await api(`/clientes/${formAberto.id}`, { method: "DELETE" });
      if (!res.ok) {
        setErroForm(await mensagemDeErro(res, "Não consegui excluir o cliente."));
        return;
      }
      apagarRascunho(chaveRascunho);
      setFormAberto(null);
      await carregar();
    } catch (err) {
      setErroForm(textoDoErro(err, "Não consegui excluir o cliente. Tente de novo."));
    } finally {
      setSalvando(false);
    }
  }

  function descartarRascunho() {
    apagarRascunho(chaveRascunho);
    setRecuperado(false);
    setForm(formAberto && formAberto !== "novo" ? dosDados(formAberto) : formVazio);
  }

  async function salvar(e: React.FormEvent) {
    e.preventDefault();
    if (salvando || !formAberto) return;
    setSalvando(true);
    setErroForm(null);
    try {
      const editando = formAberto !== "novo";
      const aniversario = normalizarAniversario(form.aniversario ?? "");
      if (ehSalao && aniversario === null) {
        setErroForm("Escreva o aniversário como dia/mês, por exemplo 25/03.");
        return;
      }
      const problemaDocumento = erroDocumento(form.documento ?? "");
      if (problemaDocumento) {
        setErroForm(problemaDocumento);
        return;
      }
      const base = { nome: form.nome, telefone: form.telefone, email: form.email, documento: soDigitos(form.documento ?? "") };
      const corpo = ehSalao ? { ...base, aniversario } : base;
      const res = await api(editando ? `/clientes/${(formAberto as Cliente).id}` : "/clientes", { method: editando ? "PUT" : "POST", body: JSON.stringify(corpo) });
      if (!res.ok) {
        setErroForm(await mensagemDeErro(res, "Não foi possível salvar o cliente."));
        return;
      }
      const criado = editando ? null : await res.json().catch(() => null);
      apagarRascunho(chaveRascunho); // salvou: o rascunho não é mais necessário
      setFormAberto(null);
      await carregar();
      // Cliente novo e a loja usa agenda: já oferece marcar o primeiro horário.
      if (criado?.id && temAgenda) {
        setAgendarPara({ id: criado.id, nome: criado.nome ?? form.nome, telefone: form.telefone || null });
        setAgendarAberto(true);
      }
    } catch (err) {
      setErroForm(textoDoErro(err, "Não foi possível salvar o cliente. Tente de novo."));
    } finally {
      setSalvando(false);
    }
  }

  async function abrirContas(c: Cliente) {
    setContasDe(c);
    setErroContas(null);
    setCarregandoContas(true);
    try {
      const res = await api(`/clientes/${c.id}/contas-receber`);
      setContas(res.ok ? await res.json() : []);
      if (!res.ok) setErroContas("Não consegui carregar as contas.");
    } finally {
      setCarregandoContas(false);
    }
  }

  async function registrarPagamento(contaId: number) {
    if (salvando || !contasDe) return;
    setSalvando(true);
    setErroContas(null);
    try {
      const res = await api(`/contas-receber/${contaId}/pagamento`, { method: "POST", body: JSON.stringify({}) });
      if (!res.ok) {
        setErroContas(await mensagemDeErro(res, "Não foi possível registrar o pagamento."));
        return;
      }
      avisarPagamento({ valor: contas.find((c) => c.id === contaId)?.valorPendente, quem: contasDe.nome });
      await Promise.all([abrirContasSemAbrir(contasDe.id), carregar()]);
    } finally {
      setSalvando(false);
    }
  }

  async function abrirContasSemAbrir(clienteId: number) {
    const res = await api(`/clientes/${clienteId}/contas-receber`);
    if (res.ok) setContas(await res.json());
  }

  function lembrar(c: Cliente, conta: ContaReceber) {
    const msg = conta.status === "VENCIDO" ? mensagemCobrancaVencida(c.nome, conta.valorPendente, conta.dataVencimento) : mensagemLembreteVencimento(c.nome, conta.valorPendente, conta.dataVencimento);
    if (!abrirWhatsApp(c.telefone, msg)) setErroContas("Este cliente não tem telefone cadastrado.");
  }

  function enviarZap(c: Cliente, mensagem?: string) {
    if (!abrirWhatsApp(c.telefone, mensagem)) {
      setAvisoZap("Este cliente não tem telefone cadastrado. Toque em Editar para colocar o número.");
      return;
    }
    setZapDe(null);
    setPromocao(null);
    setAvisoZap(null);
  }

  // Cliente atual do cartão aberto sempre com os números mais recentes (após registrar pagamento).
  const contasCliente = contasDe ? (clientes.find((c) => c.id === contasDe.id) ?? contasDe) : null;
  const totalReceber = contas.filter((c) => c.status !== "PAGO").reduce((s, c) => s + c.valorPendente, 0);
  const totalVencido = contas.filter((c) => c.status === "VENCIDO").reduce((s, c) => s + c.valorPendente, 0);

  if (!empresa) return null;

  return (
    <main className="mx-auto w-full max-w-5xl px-4 py-6 sm:px-6 space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Clientes</h1>
          <p className={`text-sm ${SUAVE.textoSuave}`}>{carregando ? "Carregando…" : `${clientes.length} ${clientes.length === 1 ? "cliente" : "clientes"}`}</p>
        </div>
        <button data-ajuda="cliente-novo" type="button" onClick={() => abrirForm("novo")} className={SUAVE.botaoPrimario}>
          + Novo cliente
        </button>
      </div>

      {clientes.length > 0 && <input data-ajuda="cliente-busca" className={SUAVE.campo} placeholder="Buscar cliente (/ mostra todos)" value={busca} onChange={(e) => setBusca(e.target.value)} aria-label="Buscar cliente" />}

      {erroGeral && (
        <p role="alert" className={`rounded-2xl p-3 text-sm ${SUAVE.seloErro}`}>
          {erroGeral}
        </p>
      )}

      {!carregando && !erroGeral && filtrados.length === 0 && (
        <p className={`${SUAVE.cartao} p-5 text-sm ${SUAVE.textoSuave}`}>{clientes.length === 0 ? "Nenhum cliente ainda. Toque em “+ Novo cliente” para cadastrar o primeiro." : "Ninguém com esse nome, telefone ou e-mail."}</p>
      )}

      <ul className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {filtrados.map((c) => {
          const temConta = c.totalVencido > 0 || c.totalPendente > 0;
          return (
            <li key={c.id} className={`${SUAVE.cartaoClicavel} flex min-w-0 flex-col gap-3 p-4`}>
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <p className="truncate font-semibold">{c.nome}</p>
                  <p className={`truncate text-sm ${SUAVE.textoFraco}`}>{c.telefone || "Sem telefone"}</p>
                  {c.email && <p className={`truncate text-xs ${SUAVE.textoFraco}`}>{c.email}</p>}
                  {ehSalao && c.aniversarioDia && <p className={`text-xs ${SUAVE.textoFraco}`}>🎂 {formatarAniversario(c.aniversarioDia, c.aniversarioMes)}</p>}
                </div>
                <button type="button" onClick={() => abrirForm(c)} className={`${SUAVE.botaoPequeno} shrink-0 ${SUAVE.seloNeutro}`} aria-label={`Editar ${c.nome}`}>
                  Editar
                </button>
              </div>

              {temConta ? (
                <button type="button" onClick={() => abrirContas(c)} className={`${SUAVE.selo} w-fit cursor-pointer text-left ${c.totalVencido > 0 ? SUAVE.seloErro : SUAVE.seloAviso}`}>
                  {c.totalVencido > 0 ? `Vencido ${brl(c.totalVencido)}` : `A receber ${brl(c.totalPendente)}`}
                  {c.proximoVencimento ? ` · ${c.totalVencido > 0 ? "venceu" : "vence"} ${dataBr(c.proximoVencimento)}` : ""} ›
                </button>
              ) : (
                <span className={`${SUAVE.selo} w-fit ${SUAVE.seloOk}`}>Em dia</span>
              )}

              {podeLimite && (
                <button type="button" onClick={() => mudarLimite(c)} className={`w-fit text-xs underline ${SUAVE.textoFraco}`}>
                  {c.limiteFiado ? `Limite de fiado: ${brl(c.limiteFiado)}` : "Pôr limite de fiado"}
                </button>
              )}

              <div className="mt-auto flex gap-2">
                {temAgenda && (
                  <button
                    type="button"
                    onClick={() => {
                      setAgendarPara({ id: c.id, nome: c.nome, telefone: c.telefone ?? null });
                      setAgendarAberto(true);
                    }}
                    className={`${SUAVE.botaoPrimario} flex-1 !py-2.5`}
                  >
                    Agendar
                  </button>
                )}
                <button type="button" onClick={() => { setAvisoZap(null); setPromocao(null); setZapDe(c); }} className={`${SUAVE.botaoSucesso} flex-1 !py-2.5`}>
                  WhatsApp
                </button>
              </div>
            </li>
          );
        })}
      </ul>

      {/* Novo / editar */}
      {formAberto && (
        <Folha titulo={formAberto === "novo" ? "Novo cliente" : `Editar ${formAberto.nome}`} aoFechar={() => setFormAberto(null)}>
          <form onSubmit={salvar} className="grid gap-3">
            {recuperado && (
              <div className={`flex flex-wrap items-center gap-2 rounded-2xl p-3 text-sm ${SUAVE.seloInfo}`}>
                <span className="flex-1">Recuperamos o que você tinha digitado.</span>
                <button type="button" onClick={descartarRascunho} className="font-bold underline">
                  Começar do zero
                </button>
              </div>
            )}
            <div>
              <label htmlFor="cli-nome" className={SUAVE.rotulo}>
                Nome
              </label>
              <input id="cli-nome" className={SUAVE.campo} value={form.nome} onChange={(e) => setForm({ ...form, nome: filtrarNomeDePessoa(e.target.value) })} required autoFocus maxLength={80} />
            </div>
            <div>
              <label htmlFor="cli-tel" className={SUAVE.rotulo}>
                Celular (opcional)
              </label>
              <input id="cli-tel" className={SUAVE.campo} type="tel" inputMode="tel" value={form.telefone} onChange={(e) => setForm({ ...form, telefone: mascaraTelefone(e.target.value) })} placeholder="(11) 98765-4321" />
            </div>
            <div>
              <label htmlFor="cli-email" className={SUAVE.rotulo}>
                E-mail (opcional)
              </label>
              <input id="cli-email" type="email" className={SUAVE.campo} value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} />
            </div>
            <div>
              <label htmlFor="cli-doc" className={SUAVE.rotulo}>
                CPF ou CNPJ (opcional)
              </label>
              <input id="cli-doc" className={SUAVE.campo} inputMode="numeric" autoComplete="off" value={form.documento ?? ""} onChange={(e) => setForm({ ...form, documento: mascaraDocumento(e.target.value) })} placeholder="000.000.000-00" maxLength={18} aria-describedby="cli-doc-ajuda" />
              <p id="cli-doc-ajuda" className={`mt-1 text-xs ${SUAVE.textoFraco}`}>
                Útil para quem compra fiado. O sistema confere se o número existe.
              </p>
            </div>
            {ehSalao && (
              <div>
                <label htmlFor="cli-aniv" className={SUAVE.rotulo}>
                  Aniversário (opcional)
                </label>
                <input id="cli-aniv" className={SUAVE.campo} inputMode="numeric" value={form.aniversario ?? ""} onChange={(e) => setForm({ ...form, aniversario: e.target.value })} placeholder="dia/mês, ex.: 25/03" maxLength={5} />
              </div>
            )}
            {erroForm && (
              <p role="alert" className={`rounded-2xl p-3 text-sm ${SUAVE.seloErro}`}>
                {erroForm}
              </p>
            )}
            <button type="submit" disabled={salvando || form.nome.trim().length < 2} className={SUAVE.botaoPrimario}>
              {salvando ? "Salvando…" : formAberto === "novo" && temAgenda ? "Salvar e agendar" : "Salvar cliente"}
            </button>
            {!salvando && <PorQueDesligado motivo={motivoDoNome(form.nome)} />}
            {formAberto !== "novo" &&
              (confirmarExcluir ? (
                <div className={`grid gap-2 rounded-2xl p-3 text-sm ${SUAVE.seloErro}`}>
                  <p className="font-semibold">Excluir {formAberto.nome}?</p>
                  <p>{avisoAoApagarCliente(empresa?.modulos ?? [])}</p>
                  <div className="flex flex-wrap justify-end gap-2">
                    <button type="button" onClick={() => setConfirmarExcluir(false)} disabled={salvando} className={`${SUAVE.botaoSecundario} !py-2`}>
                      Voltar
                    </button>
                    <button type="button" onClick={excluir} disabled={salvando} className="min-h-11 rounded-2xl bg-rose-600 px-4 text-sm font-semibold text-white hover:bg-rose-700 disabled:opacity-60">
                      {salvando ? "Excluindo…" : "Sim, excluir"}
                    </button>
                  </div>
                </div>
              ) : (
                <button type="button" onClick={() => setConfirmarExcluir(true)} className="min-h-11 rounded-2xl text-sm font-semibold text-rose-700 hover:bg-rose-50 dark:text-rose-300 dark:hover:bg-rose-400/10">
                  Excluir cliente
                </button>
              ))}
          </form>
        </Folha>
      )}

      {/* WhatsApp */}
      {zapDe && (
        <Folha titulo={`WhatsApp · ${zapDe.nome}`} subtitulo={zapDe.telefone ?? "Sem telefone cadastrado"} aoFechar={() => { setZapDe(null); setPromocao(null); }}>
          {promocao === null ? (
            <div className="grid gap-2">
              <button type="button" onClick={() => enviarZap(zapDe)} className={`${SUAVE.botaoSecundario} !justify-start`}>
                💬 Conversar
              </button>
              {temCobrancas && (
                <button type="button" disabled={!zapDe.saldoDevedor || zapDe.saldoDevedor <= 0} onClick={() => enviarZap(zapDe, mensagemCobrarFiado(zapDe.nome, zapDe.saldoDevedor ?? 0))} className={`${SUAVE.botaoSecundario} !justify-start`}>
                  💰 Cobrar o que deve
                </button>
              )}
              {temVendas && (
                <button type="button" onClick={() => enviarZap(zapDe, mensagemAgradecerCompra(zapDe.nome))} className={`${SUAVE.botaoSecundario} !justify-start`}>
                  🙏 Agradecer a compra
                </button>
              )}
              <button type="button" onClick={() => setPromocao(mensagemPromocaoPadrao(zapDe.nome))} className={`${SUAVE.botaoSecundario} !justify-start`}>
                🎁 Enviar promoção
              </button>
              {temAgenda && (
                <button type="button" onClick={() => enviarZap(zapDe, mensagemLinkAgendamento(zapDe.nome, `${window.location.origin}/agendar/${empresa.id}`))} className={`${SUAVE.botaoSecundario} !justify-start`}>
                  📅 Enviar link para agendar
                </button>
              )}
            </div>
          ) : (
            <div className="grid gap-3">
              <label htmlFor="msg-promo" className={SUAVE.rotulo}>
                Mensagem
              </label>
              <textarea id="msg-promo" className={SUAVE.campo} rows={5} value={promocao} onChange={(e) => setPromocao(e.target.value)} autoFocus />
              <div className="flex gap-2">
                <button type="button" onClick={() => setPromocao(null)} className={`${SUAVE.botaoSecundario} flex-1`}>
                  Voltar
                </button>
                <button type="button" disabled={!promocao.trim()} onClick={() => enviarZap(zapDe, promocao.trim())} className={`${SUAVE.botaoSucesso} flex-1`}>
                  Abrir WhatsApp
                </button>
              </div>
            </div>
          )}
          {avisoZap && (
            <p role="alert" className={`mt-3 rounded-2xl p-3 text-sm ${SUAVE.seloAviso}`}>
              {avisoZap}
            </p>
          )}
        </Folha>
      )}

      {/* Contas a receber */}
      {contasCliente && (
        <Folha titulo={`Contas de ${contasCliente.nome}`} subtitulo={contasCliente.telefone ?? undefined} aoFechar={() => { setContasDe(null); setContas([]); }}>
          <div className="grid gap-3">
            {contas.length > 1 && (
              <div className="grid grid-cols-2 gap-3">
                <div className="rounded-2xl bg-slate-100 p-3 dark:bg-slate-700">
                  <p className={`text-xs ${SUAVE.textoSuave}`}>A receber</p>
                  <p className="text-lg font-bold">{brl(totalReceber)}</p>
                </div>
                <div className={`rounded-2xl p-3 ${SUAVE.seloErro}`}>
                  <p className="text-xs">Vencido</p>
                  <p className="text-lg font-bold">{brl(totalVencido)}</p>
                </div>
              </div>
            )}
            {erroContas && (
              <p role="alert" className={`rounded-2xl p-3 text-sm ${SUAVE.seloErro}`}>
                {erroContas}
              </p>
            )}
            {carregandoContas ? (
              <p className={`py-4 text-center text-sm ${SUAVE.textoFraco}`}>Carregando…</p>
            ) : contas.length === 0 ? (
              <p className={`py-4 text-center text-sm ${SUAVE.textoFraco}`}>Nenhuma conta no fiado.</p>
            ) : (
              contas.map((conta) => (
                <div key={conta.id} className="grid gap-2 rounded-2xl border border-slate-200 p-3 dark:border-slate-700">
                  <div className="flex items-center justify-between gap-2">
                    <span className={`text-sm ${SUAVE.textoSuave}`}>Venda #{conta.vendaId}</span>
                    <span className={`${SUAVE.selo} ${conta.status === "PAGO" ? SUAVE.seloOk : conta.status === "VENCIDO" ? SUAVE.seloErro : SUAVE.seloAviso}`}>{conta.status === "PAGO" ? "Pago" : conta.status === "VENCIDO" ? "Vencido" : "Pendente"}</span>
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-bold">{brl(conta.status === "PAGO" ? conta.valorOriginal : conta.valorPendente)}</span>
                    <span className={`text-sm ${SUAVE.textoSuave}`}>{conta.status === "PAGO" ? `Pago em ${conta.dataPagamento ? dataBr(conta.dataPagamento) : "—"}` : `Vence ${dataBr(conta.dataVencimento)}`}</span>
                  </div>
                  {conta.status !== "PAGO" && (
                    <div className="flex gap-2">
                      <button type="button" onClick={() => lembrar(contasCliente, conta)} className={`${SUAVE.botaoSucesso} flex-1 !py-2`}>
                        Lembrar no WhatsApp
                      </button>
                      <button type="button" disabled={salvando} onClick={() => registrarPagamento(conta.id)} className={`${SUAVE.botaoPrimario} flex-1 !py-2`}>
                        Já pagou
                      </button>
                    </div>
                  )}
                </div>
              ))
            )}
          </div>
        </Folha>
      )}

      <AgendamentoRapido aberto={agendarAberto} aoFechar={() => setAgendarAberto(false)} aoCriar={() => {}} clienteInicial={agendarPara} horarioInicial={null} />
    </main>
  );
}
