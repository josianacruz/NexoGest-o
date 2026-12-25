"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import Modal from "../../../_components/Modal";
import { useEmpresa } from "../../../_suave/EmpresaContext";
import { SUAVE } from "../../../_suave/tokens";
import { novaChave } from "../../../../lib/pedidoOnline";
import { reais } from "../../../../lib/dinheiro";
import { criarLinkWhatsAppComTexto } from "../../../../lib/whatsapp";

interface TipoCasco { id: number; nome: string; valorGarantia: number; ativo: boolean }
interface Pendente {
  clienteId: number;
  clienteNome: string;
  telefone?: string | null;
  tipoCascoId: number;
  tipoNome: string;
  quantidade: number;
  garantia: number;
  prazo?: string | null;
  atrasado: boolean;
}
interface Resumo { linhas: Pendente[]; porTipo: { tipo: string; quantidade: number }[]; totalCascos: number; totalGarantia: number; atrasados: number }
interface Movimento { id: number; data: string; tipo: "levou" | "devolveu"; quantidade: number; garantia: number; formaGarantia?: string | null; clienteNome: string; tipoNome: string; observacao?: string | null }
interface ClienteSimples { id: number; nome: string; telefone?: string | null }

type Lancamento = { tipo: "levou" | "devolveu"; clienteId?: number; tipoCascoId?: number; quantidade?: number };

const dataCurta = (iso: string) => new Date(iso).toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit" });
const campo = "min-h-11 w-full rounded-2xl border border-slate-200 bg-white px-3 text-sm dark:border-slate-700 dark:bg-white/5";

function mensagemLembrete(nome: string, quantidade: number, tipo: string) {
  return `Oi, ${nome.split(" ")[0]}! Tudo bem? Passando para lembrar que ficaram ${quantidade} ${tipo} com você. Quando puder, traz o vazio aqui. Obrigado!`;
}

// Cascos e vasilhames: quem levou casco cheio sem deixar o vazio, quantos, a garantia que ficou e o prazo.
// Atrasados aparecem primeiro, com o botão de lembrar pelo WhatsApp.
export default function CascosPage() {
  const { empresa, api } = useEmpresa();
  const [resumo, setResumo] = useState<Resumo | null>(null);
  const [tipos, setTipos] = useState<TipoCasco[]>([]);
  const [podeAdministrar, setPodeAdministrar] = useState(false);
  const [movimentos, setMovimentos] = useState<Movimento[]>([]);
  const [erro, setErro] = useState(false);
  const [recarregar, setRecarregar] = useState(0);
  const [lancando, setLancando] = useState<Lancamento | null>(null);
  const [editandoTipos, setEditandoTipos] = useState(false);
  const [busca, setBusca] = useState("");

  useEffect(() => {
    if (!empresa) return;
    let vivo = true;
    api("/deposito/cascos")
      .then((r) => (r.ok ? r.json() : Promise.reject()))
      .then((d: Resumo) => { if (vivo) { setErro(false); setResumo(d); } })
      .catch(() => vivo && setErro(true));
    api("/deposito/cascos/tipos")
      .then((r) => (r.ok ? r.json() : Promise.reject()))
      .then((d: { podeAdministrar: boolean; tipos: TipoCasco[] }) => { if (vivo) { setTipos(d.tipos ?? []); setPodeAdministrar(d.podeAdministrar); } })
      .catch(() => undefined);
    api("/deposito/cascos/movimentos")
      .then((r) => (r.ok ? r.json() : Promise.reject()))
      .then((d: Movimento[]) => vivo && setMovimentos(d ?? []))
      .catch(() => undefined);
    return () => { vivo = false; };
  }, [empresa?.id, recarregar]);

  if (!empresa) return null;
  const ativos = tipos.filter((t) => t.ativo);
  const termo = busca.trim().toLowerCase();
  const linhas = (resumo?.linhas ?? []).filter((l) => !termo || l.clienteNome.toLowerCase().includes(termo));

  return (
    <main className="mx-auto w-full max-w-3xl space-y-4 px-4 py-6 sm:px-6">
      <header>
        <Link href="/deposito" className={`text-sm ${SUAVE.textoSuave} underline`}>← Depósito</Link>
        <h1 className="mt-1 font-serif text-2xl font-semibold tracking-wide">Cascos e vasilhames</h1>
        <div className="mt-2 h-px w-10 bg-[#C9A96E]" />
        <p className={`mt-2 text-sm ${SUAVE.textoSuave}`}>Quem levou casco cheio sem deixar o vazio. Quando a pessoa devolver, dê baixa aqui.</p>
      </header>

      {ativos.length === 0 ? (
        <section className={`${SUAVE.cartao} space-y-2 p-4`}>
          <p className="text-sm">
            {podeAdministrar
              ? "Primeiro cadastre os tipos de casco que você empresta, por exemplo Casco 600 ml ou Garrafão 20 L, com o valor da garantia."
              : "A dona ainda não cadastrou os tipos de casco."}
          </p>
          {podeAdministrar && (
            <button type="button" onClick={() => setEditandoTipos(true)} className="min-h-11 rounded-2xl bg-violet-700 px-4 text-sm font-semibold text-white">
              Cadastrar tipos de casco
            </button>
          )}
        </section>
      ) : (
        <div className="flex flex-wrap gap-2">
          <button type="button" onClick={() => setLancando({ tipo: "levou" })} className="min-h-11 rounded-2xl bg-amber-600 px-4 text-sm font-semibold text-white">
            Cliente levou casco
          </button>
          <button type="button" onClick={() => setLancando({ tipo: "devolveu" })} className="min-h-11 rounded-2xl bg-emerald-600 px-4 text-sm font-semibold text-white">
            Cliente devolveu
          </button>
          {podeAdministrar && (
            <button type="button" onClick={() => setEditandoTipos(true)} className={SUAVE.chip}>Tipos de casco</button>
          )}
        </div>
      )}

      {resumo && resumo.totalCascos > 0 && (
        <section className={`${SUAVE.cartao} grid grid-cols-2 gap-3 p-4 text-sm sm:grid-cols-3`}>
          <p><span className="block text-2xl font-semibold">{resumo.totalCascos}</span>cascos com clientes</p>
          <p><span className="block text-2xl font-semibold">{reais(resumo.totalGarantia)}</span>de garantia guardada</p>
          <p className={resumo.atrasados > 0 ? "text-rose-700 dark:text-rose-300" : ""}><span className="block text-2xl font-semibold">{resumo.atrasados}</span>passaram do prazo</p>
          {resumo.porTipo.length > 1 && (
            <p className={`col-span-full text-xs ${SUAVE.textoSuave}`}>{resumo.porTipo.map((t) => `${t.quantidade} ${t.tipo}`).join(" · ")}</p>
          )}
        </section>
      )}

      {erro ? (
        <p className={`rounded-2xl p-3 text-sm ${SUAVE.seloErro}`}>Não consegui carregar os cascos. Tente de novo daqui a pouco.</p>
      ) : resumo === null ? (
        <p className={`text-sm ${SUAVE.textoSuave}`}>Carregando…</p>
      ) : resumo.linhas.length === 0 ? (
        ativos.length > 0 && <p className={`text-sm ${SUAVE.textoSuave}`}>Nenhum cliente está com casco agora.</p>
      ) : (
        <section className="space-y-2">
          <h2 className="font-semibold">Quem está com casco</h2>
          {resumo.linhas.length > 8 && (
            <input value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Buscar cliente" aria-label="Buscar cliente" className={campo} />
          )}
          <ul className={`${SUAVE.cartao} divide-y divide-black/5 dark:divide-white/5`}>
            {linhas.map((l) => {
              const zap = criarLinkWhatsAppComTexto(l.telefone, mensagemLembrete(l.clienteNome, l.quantidade, l.tipoNome));
              return (
                <li key={`${l.clienteId}-${l.tipoCascoId}`} className="flex flex-wrap items-center gap-x-3 gap-y-2 px-4 py-3">
                  <span className="min-w-0 flex-1">
                    <span className="font-semibold">{l.clienteNome}</span>
                    <span className={`block text-xs ${SUAVE.textoSuave}`}>
                      {[`${l.quantidade} ${l.tipoNome}`, l.garantia > 0 && `garantia ${reais(l.garantia)}`, l.prazo && `devolver até ${dataCurta(l.prazo)}`].filter(Boolean).join(" · ")}
                    </span>
                  </span>
                  {l.atrasado && <span className={`rounded-full px-2 py-0.5 text-xs font-semibold ${SUAVE.seloErro}`}>atrasado</span>}
                  {zap && (
                    <a href={zap} target="_blank" rel="noopener noreferrer" className={SUAVE.chip}>Lembrar</a>
                  )}
                  <button type="button" onClick={() => setLancando({ tipo: "devolveu", clienteId: l.clienteId, tipoCascoId: l.tipoCascoId, quantidade: l.quantidade })} className="min-h-10 rounded-2xl bg-emerald-600 px-3 text-sm font-semibold text-white">
                    Devolveu
                  </button>
                </li>
              );
            })}
          </ul>
        </section>
      )}

      {movimentos.length > 0 && (
        <section className="space-y-2">
          <h2 className="font-semibold">Últimos lançamentos</h2>
          <ul className={`${SUAVE.cartao} divide-y divide-black/5 text-sm dark:divide-white/5`}>
            {movimentos.slice(0, 30).map((m) => (
              <li key={m.id} className="px-4 py-2">
                <span className={m.tipo === "levou" ? "font-semibold text-amber-700 dark:text-amber-300" : "font-semibold text-emerald-700 dark:text-emerald-300"}>
                  {m.tipo === "levou" ? "Levou" : "Devolveu"} {Math.abs(m.quantidade)} {m.tipoNome}
                </span>{" "}
                · {m.clienteNome}
                <span className={`block text-xs ${SUAVE.textoSuave}`}>
                  {[
                    new Date(m.data).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" }),
                    m.garantia !== 0 && `${m.garantia > 0 ? "garantia" : "garantia devolvida"} ${reais(Math.abs(m.garantia))}${m.formaGarantia ? ` no ${m.formaGarantia === "pix" ? "Pix" : "dinheiro"}` : ""}`,
                    m.observacao,
                  ].filter(Boolean).join(" · ")}
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}

      {lancando && (
        <LancarCasco
          inicial={lancando}
          tipos={ativos}
          pendentes={resumo?.linhas ?? []}
          api={api}
          onFechar={() => setLancando(null)}
          onLancado={() => { setLancando(null); setRecarregar((n) => n + 1); }}
        />
      )}
      {editandoTipos && (
        <TiposDeCasco tipos={tipos} api={api} onFechar={() => { setEditandoTipos(false); setRecarregar((n) => n + 1); }} />
      )}
    </main>
  );
}

function LancarCasco({ inicial, tipos, pendentes, api, onFechar, onLancado }: {
  inicial: Lancamento;
  tipos: TipoCasco[];
  pendentes: Pendente[];
  api: (caminho: string, init?: RequestInit) => Promise<Response>;
  onFechar: () => void;
  onLancado: () => void;
}) {
  const levou = inicial.tipo === "levou";
  const [clientes, setClientes] = useState<ClienteSimples[]>([]);
  const [clienteId, setClienteId] = useState(inicial.clienteId ?? 0);
  const [novo, setNovo] = useState(false);
  const [nomeNovo, setNomeNovo] = useState("");
  const [telefoneNovo, setTelefoneNovo] = useState("");
  const [tipoId, setTipoId] = useState(inicial.tipoCascoId ?? (tipos.length === 1 ? tipos[0].id : 0));
  const [quantidade, setQuantidade] = useState(inicial.quantidade ? String(inicial.quantidade) : "1");
  const [garantia, setGarantia] = useState(false);
  const [forma, setForma] = useState<"dinheiro" | "pix">("dinheiro");
  const [prazo, setPrazo] = useState("");
  const [observacao, setObservacao] = useState("");
  const [erro, setErro] = useState<string | null>(null);
  const [aviso, setAviso] = useState<string | null>(null);
  const [enviando, setEnviando] = useState(false);
  const [chave] = useState(novaChave);

  useEffect(() => {
    if (!levou) return;
    api("/deposito/cascos/clientes").then((r) => (r.ok ? r.json() : [])).then((d: ClienteSimples[]) => setClientes(d ?? [])).catch(() => undefined);
  }, [levou]);

  // Na devolução, só aparece quem está com casco.
  const comCasco = Array.from(new Map(pendentes.map((p) => [p.clienteId, p.clienteNome])).entries());
  const pendente = pendentes.find((p) => p.clienteId === clienteId && p.tipoCascoId === tipoId);
  const tipo = tipos.find((t) => t.id === tipoId);
  const q = Math.trunc(Number(quantidade) || 0);
  const valorGarantia = levou && tipo ? tipo.valorGarantia * q : pendente && q > 0 ? (pendente.garantia / pendente.quantidade) * Math.min(q, pendente.quantidade) : 0;

  async function enviar(e: React.FormEvent) {
    e.preventDefault();
    if (enviando) return;
    if (levou ? !novo && !clienteId : !clienteId) return setErro("Escolha o cliente.");
    if (levou && novo && nomeNovo.trim().length < 2) return setErro("Escreva o nome do cliente.");
    if (!tipoId) return setErro("Escolha o tipo de casco.");
    if (q < 1) return setErro("Informe quantos cascos.");
    setErro(null);
    setEnviando(true);
    const corpo = levou
      ? { clienteId: novo ? 0 : clienteId, nomeClienteNovo: novo ? nomeNovo : null, telefoneClienteNovo: novo ? telefoneNovo : null, tipoCascoId: tipoId, quantidade: q, cobrouGarantia: garantia, formaGarantia: garantia ? forma : null, prazoDias: prazo ? Number(prazo) : null, observacao, chave }
      : { clienteId, tipoCascoId: tipoId, quantidade: q, devolverGarantia: garantia, formaGarantia: garantia ? forma : null, observacao, chave };
    try {
      const r = await api(levou ? "/deposito/cascos/levou" : "/deposito/cascos/devolveu", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(corpo) });
      const d = await r.json().catch(() => null);
      if (!r.ok) return setErro(d?.mensagem ?? "Não foi possível lançar. Tente de novo.");
      if (d?.caixaFechado) {
        setAviso("Lançado. O caixa está fechado, então a garantia não entrou na gaveta: guarde o dinheiro à parte.");
        return;
      }
      onLancado();
    } catch {
      setErro("Sem conexão com o servidor. Tente de novo.");
    } finally {
      setEnviando(false);
    }
  }

  if (aviso)
    return (
      <Modal titulo="Cliente levou casco" onFechar={onLancado}>
        <p className="text-sm">{aviso}</p>
        <button type="button" onClick={onLancado} className="mt-3 min-h-12 w-full rounded-2xl bg-violet-700 px-4 font-semibold text-white">Ok</button>
      </Modal>
    );

  return (
    <Modal titulo={levou ? "Cliente levou casco" : "Cliente devolveu casco"} onFechar={onFechar}>
      <form onSubmit={enviar} className="flex flex-col gap-3">
        <label className="flex flex-col gap-1 text-sm font-semibold">
          Cliente
          {levou && novo ? (
            <span className="flex flex-col gap-2">
              <input value={nomeNovo} onChange={(e) => setNomeNovo(e.target.value)} maxLength={100} placeholder="Nome do cliente" className={campo} />
              <input value={telefoneNovo} onChange={(e) => setTelefoneNovo(e.target.value)} inputMode="tel" maxLength={20} placeholder="WhatsApp (opcional)" className={campo} />
            </span>
          ) : (
            <select value={clienteId || ""} onChange={(e) => setClienteId(Number(e.target.value))} className={campo}>
              <option value="">Escolha o cliente</option>
              {levou
                ? clientes.map((c) => <option key={c.id} value={c.id}>{c.nome}</option>)
                : comCasco.map(([id, nome]) => <option key={id} value={id}>{nome}</option>)}
            </select>
          )}
        </label>
        {levou && (
          <button type="button" onClick={() => setNovo((v) => !v)} className={`self-start text-sm font-semibold text-violet-700 underline dark:text-violet-300`}>
            {novo ? "Escolher cliente da lista" : "+ Cliente novo"}
          </button>
        )}
        <div className="flex gap-2">
          <label className="flex flex-1 flex-col gap-1 text-sm font-semibold">
            Casco
            <select value={tipoId || ""} onChange={(e) => setTipoId(Number(e.target.value))} className={campo}>
              <option value="">Escolha</option>
              {tipos.map((t) => <option key={t.id} value={t.id}>{t.nome}</option>)}
            </select>
          </label>
          <label className="flex w-28 flex-col gap-1 text-sm font-semibold">
            Quantos
            <input type="number" min={1} inputMode="numeric" value={quantidade} onChange={(e) => setQuantidade(e.target.value)} className={campo} />
          </label>
        </div>
        {!levou && pendente && <p className={`text-xs ${SUAVE.textoSuave}`}>Está com {pendente.quantidade} {pendente.tipoNome}{pendente.garantia > 0 ? `, garantia de ${reais(pendente.garantia)}` : ""}.</p>}
        {levou && (
          <label className="flex flex-col gap-1 text-sm font-semibold">
            Prazo para devolver (opcional)
            <select value={prazo} onChange={(e) => setPrazo(e.target.value)} className={campo}>
              <option value="">Sem prazo</option>
              <option value="1">Amanhã</option>
              <option value="3">3 dias</option>
              <option value="7">1 semana</option>
              <option value="15">15 dias</option>
              <option value="30">30 dias</option>
            </select>
          </label>
        )}
        {valorGarantia > 0 && (
          <div className="space-y-2">
            <label className="flex items-center gap-2 text-sm font-semibold">
              <input type="checkbox" checked={garantia} onChange={(e) => setGarantia(e.target.checked)} className="h-5 w-5" />
              {levou ? `Cobrei a garantia (${reais(valorGarantia)})` : `Devolvi a garantia (${reais(valorGarantia)})`}
            </label>
            {garantia && (
              <div className="flex gap-2">
                {(["dinheiro", "pix"] as const).map((f) => (
                  <button key={f} type="button" aria-pressed={forma === f} onClick={() => setForma(f)} className={forma === f ? SUAVE.chipAtivo : SUAVE.chip}>
                    {f === "pix" ? "Pix" : "Dinheiro"}
                  </button>
                ))}
              </div>
            )}
            {garantia && forma === "dinheiro" && <p className={`text-xs ${SUAVE.textoSuave}`}>{levou ? "Entra na gaveta do caixa aberto." : "Sai da gaveta do caixa aberto."}</p>}
          </div>
        )}
        <label className="flex flex-col gap-1 text-sm font-semibold">
          Observação (opcional)
          <input value={observacao} onChange={(e) => setObservacao(e.target.value)} maxLength={200} className={campo} />
        </label>
        {erro && <p role="alert" className={`rounded-2xl p-3 text-sm ${SUAVE.seloErro}`}>{erro}</p>}
        <button type="submit" disabled={enviando} className={`min-h-12 rounded-2xl px-4 font-semibold text-white disabled:opacity-60 ${levou ? "bg-amber-600" : "bg-emerald-600"}`}>
          {enviando ? "Lançando…" : levou ? "Lançar" : "Dar baixa"}
        </button>
      </form>
    </Modal>
  );
}

function TiposDeCasco({ tipos, api, onFechar }: { tipos: TipoCasco[]; api: (caminho: string, init?: RequestInit) => Promise<Response>; onFechar: () => void }) {
  const [lista, setLista] = useState(tipos);
  const [nome, setNome] = useState("");
  const [valor, setValor] = useState("");
  const [erro, setErro] = useState<string | null>(null);
  const [enviando, setEnviando] = useState(false);
  const numero = (t: string) => Number(t.replace(",", ".")) || 0;

  async function salvar(corpo: { nome: string; valorGarantia: number; ativo: boolean }, id?: number) {
    if (enviando) return;
    setErro(null);
    setEnviando(true);
    try {
      const r = await api(id ? `/deposito/cascos/tipos/${id}` : "/deposito/cascos/tipos", { method: id ? "PUT" : "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(corpo) });
      const d = await r.json().catch(() => null);
      if (!r.ok) return setErro(d?.mensagem ?? "Não foi possível salvar.");
      setLista((l) => (id ? l.map((t) => (t.id === id ? d : t)) : [...l, d]));
      if (!id) { setNome(""); setValor(""); }
    } catch {
      setErro("Sem conexão com o servidor. Tente de novo.");
    } finally {
      setEnviando(false);
    }
  }

  return (
    <Modal titulo="Tipos de casco" onFechar={onFechar}>
      <div className="flex flex-col gap-3">
        {lista.length > 0 && (
          <ul className="divide-y divide-black/5 text-sm dark:divide-white/5">
            {lista.map((t) => (
              <li key={t.id} className="flex items-center gap-2 py-2">
                <span className={`flex-1 ${t.ativo ? "" : "line-through opacity-60"}`}>{t.nome} · garantia {reais(t.valorGarantia)}</span>
                <button type="button" onClick={() => salvar({ nome: t.nome, valorGarantia: t.valorGarantia, ativo: !t.ativo }, t.id)} className={SUAVE.chip}>
                  {t.ativo ? "Parar de usar" : "Voltar a usar"}
                </button>
              </li>
            ))}
          </ul>
        )}
        <form onSubmit={(e) => { e.preventDefault(); salvar({ nome, valorGarantia: numero(valor), ativo: true }); }} className="flex flex-col gap-2">
          <label className="flex flex-col gap-1 text-sm font-semibold">
            Novo tipo
            <input value={nome} onChange={(e) => setNome(e.target.value)} maxLength={60} placeholder="Ex.: Casco 600 ml, Garrafão 20 L" className={campo} />
          </label>
          <label className="flex flex-col gap-1 text-sm font-semibold">
            Garantia por casco (R$)
            <input value={valor} onChange={(e) => setValor(e.target.value)} inputMode="decimal" placeholder="0,00" className={campo} />
          </label>
          {erro && <p role="alert" className={`rounded-2xl p-3 text-sm ${SUAVE.seloErro}`}>{erro}</p>}
          <button type="submit" disabled={enviando} className="min-h-12 rounded-2xl bg-violet-700 px-4 font-semibold text-white disabled:opacity-60">Adicionar</button>
        </form>
      </div>
    </Modal>
  );
}
