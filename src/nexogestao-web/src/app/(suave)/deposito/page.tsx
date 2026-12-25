"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import Modal from "../../_components/Modal";
import { useEmpresa } from "../../_suave/EmpresaContext";
import { SUAVE } from "../../_suave/tokens";
import { novaChave } from "../../../lib/pedidoOnline";
import EntradaPelaNota from "./EntradaPelaNota";

interface ItemDoEstoque {
  id: number;
  nome: string;
  codigo?: string | null;
  categoria?: string | null;
  unidade: "un" | "ml" | "g";
  conteudoMl: number;
  estoque: number;
  estoqueMl: number;
  saldo: number;
  estoqueMinimo: number;
  ativo: boolean;
  estoqueBaixo: boolean;
  negativo: boolean;
  saldoEscondido?: boolean;
}

interface ResumoInventario {
  id: number;
  referencia: string;
  status: "Contagem" | "Conferencia" | "AguardandoAprovacao" | "Fechado" | "Cancelado";
  itens: number;
  contados: number;
}
const NOME_DO_STATUS: Record<ResumoInventario["status"], string> = {
  Contagem: "em contagem",
  Conferencia: "conferindo as diferenças",
  AguardandoAprovacao: "esperando aprovação",
  Fechado: "fechado",
  Cancelado: "cancelado",
};

// Litro e kg só na tela: o banco guarda em ml e g (1 L = 1000 ml).
function textoDoSaldo(i: ItemDoEstoque): string {
  if (i.saldoEscondido) return "";
  const n = (v: number) => (Math.round(v * 100) / 100).toLocaleString("pt-BR");
  if (i.unidade === "un") return `${n(i.saldo)} un`;
  const grande = i.unidade === "ml" ? "L" : "kg";
  const total = Math.abs(i.saldo) >= 1000 ? `${n(i.saldo / 1000)} ${grande}` : `${n(i.saldo)} ${i.unidade}`;
  const fechadas = i.conteudoMl > 0 ? ` (${i.estoque} fechad${i.unidade === "ml" ? "as" : "os"}${i.estoqueMl > 0 ? ` + ${n(i.estoqueMl)} ${i.unidade} na aberta` : ""})` : "";
  return total + fechadas;
}

interface Movimento {
  id: number;
  data: string;
  tipo: "compra" | "saida";
  produtoNome: string;
  quantidade: number;
  unidade: string;
  saldoDepois: number | null;
  fornecedor?: string | null;
  notaFiscal?: string | null;
  destino?: string | null;
  motivoTipo?: string | null;
  motivo?: string | null;
  responsavel?: string | null;
}

const MOTIVOS: [string, string][] = [["perda", "Perda"], ["avaria", "Avaria / quebrou"], ["consumo", "Consumo da casa"], ["vencido", "Vencido"], ["outro", "Outro"]];
const NOME_DO_MOTIVO = Object.fromEntries(MOTIVOS);
const numero = (v: number) => (Math.round(v * 100) / 100).toLocaleString("pt-BR");

// Depósito: o estoque atual de cada produto, na unidade dele, com o que está no mínimo em destaque,
// e as entradas (chegou mercadoria) e saídas (perda, avaria, consumo...) lançadas com quem fez e quando.
export default function DepositoPage() {
  const { empresa, api } = useEmpresa();
  const router = useRouter();
  const [itens, setItens] = useState<ItemDoEstoque[] | null>(null);
  const [movimentos, setMovimentos] = useState<Movimento[]>([]);
  const [fornecedores, setFornecedores] = useState<string[]>([]);
  const [erro, setErro] = useState(false);
  const [busca, setBusca] = useState("");
  const [soBaixo, setSoBaixo] = useState(false);
  const [lancando, setLancando] = useState<"entrada" | "saida" | null>(null);
  const [pelaNota, setPelaNota] = useState(false);
  const [avisoNota, setAvisoNota] = useState<string | null>(null);
  const [recarregar, setRecarregar] = useState(0);
  const [inventarios, setInventarios] = useState<ResumoInventario[]>([]);
  const [podeAdministrar, setPodeAdministrar] = useState(false);
  const [abrindo, setAbrindo] = useState(false);
  const [erroInventario, setErroInventario] = useState<string | null>(null);

  useEffect(() => {
    if (!empresa) return;
    let vivo = true;
    api("/deposito/estoque")
      .then((r) => (r.ok ? r.json() : Promise.reject()))
      .then((d: ItemDoEstoque[]) => {
        if (!vivo) return;
        setErro(false);
        setItens(d);
      })
      .catch(() => vivo && setErro(true));
    api("/deposito/movimentos")
      .then((r) => (r.ok ? r.json() : Promise.reject()))
      .then((d: { linhas: Movimento[]; fornecedores: string[] }) => {
        if (!vivo) return;
        setMovimentos(d.linhas ?? []);
        setFornecedores(d.fornecedores ?? []);
      })
      .catch(() => undefined);
    api("/deposito/inventarios")
      .then((r) => (r.ok ? r.json() : Promise.reject()))
      .then((d: { podeAdministrar: boolean; inventarios: ResumoInventario[] }) => {
        if (!vivo) return;
        setInventarios(d.inventarios ?? []);
        setPodeAdministrar(d.podeAdministrar);
      })
      .catch(() => undefined);
    return () => {
      vivo = false;
    };
  }, [empresa?.id, recarregar]);

  if (!empresa) return null;
  const termo = busca.trim().toLowerCase();
  const visiveis = (itens ?? []).filter(
    (i) => (!soBaixo || i.estoqueBaixo || i.negativo) && (!termo || i.nome.toLowerCase().includes(termo) || (i.codigo ?? "").includes(termo))
  );
  const baixos = (itens ?? []).filter((i) => i.estoqueBaixo || i.negativo).length;
  const aberto = inventarios.find((i) => i.status === "Contagem" || i.status === "Conferencia" || i.status === "AguardandoAprovacao");

  async function abrirInventario() {
    if (abrindo || !window.confirm("Abrir o inventário do mês agora? O saldo de hoje fica guardado para comparar com a contagem.")) return;
    setAbrindo(true);
    setErroInventario(null);
    try {
      const r = await api("/deposito/inventarios", { method: "POST", headers: { "Content-Type": "application/json" }, body: "{}" });
      const d = await r.json().catch(() => null);
      if (!r.ok) {
        setErroInventario(d?.mensagem ?? "Não consegui abrir o inventário agora.");
        return;
      }
      router.push(`/deposito/inventario?id=${d.id}`);
    } catch {
      setErroInventario("Sem conexão com o servidor. Tente de novo.");
    } finally {
      setAbrindo(false);
    }
  }

  return (
    <main className="mx-auto w-full max-w-3xl space-y-4 px-4 py-6 sm:px-6">
      <header>
        <h1 className="font-serif text-2xl font-semibold tracking-wide">Depósito</h1>
        <div className="mt-2 h-px w-10 bg-[#C9A96E]" />
        <p className={`mt-2 text-sm ${SUAVE.textoSuave}`}>O que tem agora de cada produto. Copão e combo não aparecem aqui: o estoque deles é o dos insumos.</p>
      </header>

      <div className="flex flex-wrap gap-2">
        <button type="button" onClick={() => setLancando("entrada")} className="min-h-11 rounded-2xl bg-emerald-600 px-4 text-sm font-semibold text-white">
          + Entrada de mercadoria
        </button>
        <button type="button" onClick={() => { setAvisoNota(null); setPelaNota(true); }} className="min-h-11 rounded-2xl border border-emerald-600 px-4 text-sm font-semibold text-emerald-700 dark:text-emerald-300">
          Entrada pela nota (XML)
        </button>
        <button type="button" onClick={() => setLancando("saida")} className="min-h-11 rounded-2xl bg-rose-600 px-4 text-sm font-semibold text-white">
          − Saída
        </button>
        <Link href="/deposito/cascos" className={`${SUAVE.chip} inline-flex items-center`}>
          Cascos
        </Link>
        {podeAdministrar && (
          <Link href="/deposito/contas-a-pagar" className={`${SUAVE.chip} inline-flex items-center`}>
            Contas a pagar
          </Link>
        )}
        {podeAdministrar && (
          <Link href="/deposito/relatorios" className={`${SUAVE.chip} inline-flex items-center`}>
            Relatórios
          </Link>
        )}
      </div>

      {avisoNota && <p role="status" className="rounded-2xl bg-emerald-50 p-3 text-sm text-emerald-900 dark:bg-emerald-400/10 dark:text-emerald-100">{avisoNota}</p>}

      <section className={`${SUAVE.cartao} space-y-2 p-4`}>
        <h2 className="font-semibold">Inventário do mês</h2>
        {aberto ? (
          <p className="text-sm">
            O inventário {aberto.referencia} está {NOME_DO_STATUS[aberto.status]}
            {aberto.status === "Contagem" ? ` (${aberto.contados} de ${aberto.itens} contados)` : ""}.{" "}
            <Link href={`/deposito/inventario?id=${aberto.id}`} className="font-semibold text-violet-700 underline dark:text-violet-300">
              {aberto.status === "Contagem" ? "Abrir a folha de contagem" : "Ver o inventário"}
            </Link>
          </p>
        ) : podeAdministrar ? (
          <>
            <p className={`text-sm ${SUAVE.textoSuave}`}>No fim do mês, abra o inventário: a equipe conta o que tem, você confere as diferenças e aprova o ajuste.</p>
            <button type="button" disabled={abrindo} onClick={abrirInventario} className="min-h-11 rounded-2xl bg-violet-700 px-4 text-sm font-semibold text-white disabled:opacity-60">
              Abrir inventário do mês
            </button>
          </>
        ) : (
          <p className={`text-sm ${SUAVE.textoSuave}`}>Nenhum inventário aberto agora.</p>
        )}
        {erroInventario && <p role="alert" className={`rounded-2xl p-3 text-sm ${SUAVE.seloErro}`}>{erroInventario}</p>}
        {inventarios.filter((i) => i !== aberto && i.status === "Fechado").length > 0 && (
          <p className={`text-xs ${SUAVE.textoSuave}`}>
            Anteriores:{" "}
            {inventarios.filter((i) => i !== aberto && i.status === "Fechado").slice(0, 6).map((i, n) => (
              <span key={i.id}>
                {n > 0 && " · "}
                <Link href={`/deposito/inventario?id=${i.id}`} className="underline">{i.referencia}</Link>
              </span>
            ))}
          </p>
        )}
      </section>

      <div className="flex flex-wrap items-center gap-2">
        <input
          value={busca}
          onChange={(e) => setBusca(e.target.value)}
          placeholder="Buscar produto ou código"
          aria-label="Buscar produto ou código"
          className="min-h-11 min-w-0 flex-1 rounded-2xl border border-slate-200 bg-white px-3 text-sm dark:border-slate-700 dark:bg-white/5"
        />
        <button type="button" aria-pressed={soBaixo} onClick={() => setSoBaixo((v) => !v)} className={soBaixo ? SUAVE.chipAtivo : SUAVE.chip}>
          Só estoque baixo{itens ? ` (${baixos})` : ""}
        </button>
      </div>

      {erro ? (
        <p className={`rounded-2xl p-3 text-sm ${SUAVE.seloErro}`}>Não consegui carregar o estoque. Tente de novo daqui a pouco.</p>
      ) : itens === null ? (
        <p className={`text-sm ${SUAVE.textoSuave}`}>Carregando…</p>
      ) : visiveis.length === 0 ? (
        <p className={`text-sm ${SUAVE.textoSuave}`}>{soBaixo ? "Nenhum produto no estoque mínimo." : "Nenhum produto encontrado."}</p>
      ) : (
        <ul className={`${SUAVE.cartao} divide-y divide-black/5 dark:divide-white/5`}>
          {visiveis.map((i) => (
            <li key={i.id} className="flex flex-wrap items-baseline gap-x-3 gap-y-1 px-4 py-3">
              <span className="min-w-0 flex-1">
                <span className="font-semibold">{i.nome}</span>
                {!i.ativo && <span className={`ml-2 text-xs ${SUAVE.textoSuave}`}>inativo</span>}
                <span className={`block text-xs ${SUAVE.textoSuave}`}>{[i.categoria, i.codigo, `unidade: ${i.unidade}`].filter(Boolean).join(" · ")}</span>
              </span>
              <span className={`text-sm font-semibold ${i.negativo ? "text-rose-700 dark:text-rose-300" : i.estoqueBaixo ? "text-amber-700 dark:text-amber-300" : ""}`}>
                {textoDoSaldo(i)}
              </span>
              {(i.estoqueBaixo || i.negativo) && (
                <span className={`rounded-full px-2 py-0.5 text-xs font-semibold ${i.negativo ? SUAVE.seloErro : "bg-amber-100 text-amber-900 dark:bg-amber-400/20 dark:text-amber-100"}`}>
                  {i.negativo ? "negativo" : `no mínimo (${i.estoqueMinimo})`}
                </span>
              )}
            </li>
          ))}
        </ul>
      )}

      {movimentos.length > 0 && (
        <section className="space-y-2">
          <h2 className="font-semibold">Últimas entradas e saídas</h2>
          <ul className={`${SUAVE.cartao} divide-y divide-black/5 text-sm dark:divide-white/5`}>
            {movimentos.slice(0, 30).map((m) => (
              <li key={m.id} className="px-4 py-2">
                <span className={m.tipo === "compra" ? "font-semibold text-emerald-700 dark:text-emerald-300" : "font-semibold text-rose-700 dark:text-rose-300"}>
                  {m.quantidade > 0 ? "+" : ""}{numero(m.quantidade)} {m.unidade}
                </span>{" "}
                {m.produtoNome}
                <span className={`block text-xs ${SUAVE.textoSuave}`}>
                  {[
                    new Date(m.data).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" }),
                    m.tipo === "compra" ? m.fornecedor && `de ${m.fornecedor}` : NOME_DO_MOTIVO[m.motivoTipo ?? ""],
                    m.notaFiscal && `nota ${m.notaFiscal}`,
                    m.destino && `para ${m.destino}`,
                    m.motivo,
                    m.responsavel,
                    m.saldoDepois !== null && `ficou ${numero(m.saldoDepois)} ${m.unidade}`,
                  ].filter(Boolean).join(" · ")}
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}

      {pelaNota && (
        <EntradaPelaNota
          api={api}
          onFechar={() => setPelaNota(false)}
          onLancado={(m) => {
            setPelaNota(false);
            setAvisoNota(m);
            setRecarregar((n) => n + 1);
          }}
        />
      )}

      {lancando && itens && (
        <LancarMovimento
          tipo={lancando}
          itens={itens}
          fornecedores={fornecedores}
          podeAutorizar={["Dono", "Gerente", "Admin"].includes(empresa.papel)}
          api={api}
          onFechar={() => setLancando(null)}
          onLancado={() => {
            setLancando(null);
            setRecarregar((n) => n + 1);
          }}
        />
      )}
    </main>
  );
}

// Formulário de entrada (produto, quantidade, fornecedor, nota) ou saída (produto, quantidade, motivo, destino).
// Data, hora e quem lançou entram sozinhos. Cada envio leva uma chave: um toque duplo não lança duas vezes.
function LancarMovimento({ tipo, itens, fornecedores, podeAutorizar, api, onFechar, onLancado }: {
  tipo: "entrada" | "saida";
  itens: ItemDoEstoque[];
  fornecedores: string[];
  podeAutorizar: boolean;
  api: (caminho: string, init?: RequestInit) => Promise<Response>;
  onFechar: () => void;
  onLancado: () => void;
}) {
  const [produtoId, setProdutoId] = useState(0);
  const [quantidade, setQuantidade] = useState("");
  const [fracao, setFracao] = useState("");
  // Entrada em caixa/fardo: quantas unidades vêm em cada uma (o estoque conta a unidade).
  const [porCaixa, setPorCaixa] = useState("");
  const [fornecedor, setFornecedor] = useState("");
  const [notaFiscal, setNotaFiscal] = useState("");
  const [motivoTipo, setMotivoTipo] = useState("");
  const [motivo, setMotivo] = useState("");
  const [destino, setDestino] = useState("");
  const [erro, setErro] = useState<string | null>(null);
  const [enviando, setEnviando] = useState(false);
  const [chave] = useState(novaChave);
  const produto = itens.find((i) => i.id === produtoId);
  const fracionado = !!produto && produto.unidade !== "un";
  const campo = "min-h-11 w-full rounded-2xl border border-slate-200 bg-white px-3 text-sm dark:border-slate-700 dark:bg-white/5";

  async function enviar(e: React.FormEvent) {
    e.preventDefault();
    if (enviando) return;
    if (!produto) return setErro("Escolha o produto.");
    const caixa = tipo === "entrada" && !fracionado ? Math.max(1, Math.trunc(Number(porCaixa) || 1)) : 1;
    const q = Math.trunc(Number(quantidade) || 0) * caixa;
    const f = Math.trunc(Number(fracao) || 0);
    if (tipo === "entrada" && q < 1) return setErro("Informe quantas unidades chegaram.");
    if (tipo === "saida" && q < 1 && f < 1) return setErro("Informe quanto saiu.");
    if (tipo === "saida" && !motivoTipo) return setErro("Escolha o motivo da saída.");
    if (tipo === "saida" && motivoTipo === "outro" && !motivo.trim()) return setErro("Escreva o motivo da saída.");
    setErro(null);
    setEnviando(true);
    const corpo = tipo === "entrada"
      ? { produtoId, quantidade: q, fornecedor, notaFiscal, observacao: motivo, chave }
      : { produtoId, quantidade: q, fracao: f, motivoTipo, motivo, destino, chave };
    const mandar = (extra: Record<string, unknown> = {}) =>
      api(tipo === "entrada" ? "/deposito/entradas" : "/deposito/saidas", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...corpo, ...extra }),
      });
    try {
      let res = await mandar();
      if (res.status === 409) {
        const d = await res.clone().json().catch(() => null);
        if (d?.faltaEstoque && d.podeAutorizar && podeAutorizar && window.confirm(`${d.mensagem}\n\nTirar mesmo assim?`)) res = await mandar({ autorizarSemEstoque: true });
      }
      if (!res.ok) {
        const d = await res.json().catch(() => null);
        setErro(d?.mensagem ?? "Não foi possível lançar. Tente de novo.");
        return;
      }
      onLancado();
    } catch {
      setErro("Sem conexão com o servidor. Tente de novo.");
    } finally {
      setEnviando(false);
    }
  }

  return (
    <Modal titulo={tipo === "entrada" ? "Entrada de mercadoria" : "Saída de mercadoria"} onFechar={onFechar}>
      <form onSubmit={enviar} className="flex flex-col gap-3">
        <label className="flex flex-col gap-1 text-sm font-semibold">
          Produto
          <select value={produtoId || ""} onChange={(e) => setProdutoId(Number(e.target.value))} className={campo}>
            <option value="">Escolha o produto</option>
            {itens.filter((i) => i.ativo).map((i) => (
              <option key={i.id} value={i.id}>{i.nome} ({textoDoSaldo(i)})</option>
            ))}
          </select>
        </label>
        <div className="flex gap-2">
          <label className="flex flex-1 flex-col gap-1 text-sm font-semibold">
            {fracionado ? (produto!.unidade === "ml" ? "Garrafas fechadas" : "Sacos fechados") : tipo === "entrada" && Number(porCaixa) > 1 ? "Quantas caixas" : "Quantidade (un)"}
            <input type="number" min={0} inputMode="numeric" value={quantidade} onChange={(e) => setQuantidade(e.target.value)} className={campo} />
          </label>
          {tipo === "entrada" && !fracionado && (
            <label className="flex flex-1 flex-col gap-1 text-sm font-semibold">
              Unidades por caixa (se veio em caixa)
              <input type="number" min={1} inputMode="numeric" value={porCaixa} onChange={(e) => setPorCaixa(e.target.value)} placeholder="Ex.: 12" className={campo} />
            </label>
          )}
          {tipo === "saida" && fracionado && (
            <label className="flex flex-1 flex-col gap-1 text-sm font-semibold">
              E mais, da aberta ({produto!.unidade})
              <input type="number" min={0} inputMode="numeric" value={fracao} onChange={(e) => setFracao(e.target.value)} className={campo} />
            </label>
          )}
        </div>
        {tipo === "entrada" ? (
          <>
            <label className="flex flex-col gap-1 text-sm font-semibold">
              Fornecedor
              <input list="fornecedores-deposito" value={fornecedor} onChange={(e) => setFornecedor(e.target.value)} maxLength={120} className={campo} placeholder="De quem você comprou" />
              <datalist id="fornecedores-deposito">
                {fornecedores.map((f) => <option key={f} value={f} />)}
              </datalist>
            </label>
            <label className="flex flex-col gap-1 text-sm font-semibold">
              Nota fiscal (opcional)
              <input value={notaFiscal} onChange={(e) => setNotaFiscal(e.target.value)} maxLength={60} className={campo} />
            </label>
            <label className="flex flex-col gap-1 text-sm font-semibold">
              Observação (opcional)
              <input value={motivo} onChange={(e) => setMotivo(e.target.value)} maxLength={200} className={campo} />
            </label>
          </>
        ) : (
          <>
            <span className="text-sm font-semibold">Motivo</span>
            <div className="flex flex-wrap gap-2">
              {MOTIVOS.map(([v, rotulo]) => (
                <button key={v} type="button" aria-pressed={motivoTipo === v} onClick={() => setMotivoTipo(v)} className={motivoTipo === v ? SUAVE.chipAtivo : SUAVE.chip}>
                  {rotulo}
                </button>
              ))}
            </div>
            <label className="flex flex-col gap-1 text-sm font-semibold">
              {motivoTipo === "outro" ? "Qual o motivo" : "Detalhe (opcional)"}
              <input value={motivo} onChange={(e) => setMotivo(e.target.value)} maxLength={200} className={campo} />
            </label>
            <label className="flex flex-col gap-1 text-sm font-semibold">
              Para onde foi (opcional)
              <input value={destino} onChange={(e) => setDestino(e.target.value)} maxLength={120} className={campo} placeholder="Ex.: festa, outra loja, lixo" />
            </label>
          </>
        )}
        {tipo === "entrada" && !fracionado && Number(porCaixa) > 1 && Number(quantidade) > 0 && (
          <p className={`text-xs ${SUAVE.textoSuave}`}>Entram {Math.trunc(Number(quantidade)) * Math.trunc(Number(porCaixa))} unidades.</p>
        )}
        {erro && <p role="alert" className={`rounded-2xl p-3 text-sm ${SUAVE.seloErro}`}>{erro}</p>}
        <button type="submit" disabled={enviando} className={`min-h-12 rounded-2xl px-4 font-semibold text-white disabled:opacity-60 ${tipo === "entrada" ? "bg-emerald-600" : "bg-rose-600"}`}>
          {enviando ? "Lançando…" : tipo === "entrada" ? "Lançar entrada" : "Lançar saída"}
        </button>
      </form>
    </Modal>
  );
}
