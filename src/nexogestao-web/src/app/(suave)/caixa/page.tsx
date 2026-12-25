"use client";

import AvisoCaixaDeOutroDia from "../../_suave/caixa/AvisoCaixaDeOutroDia";
import { useState } from "react";
import Link from "next/link";
import { useEmpresa } from "../../_suave/EmpresaContext";
import { regraDoCaixa } from "../../../lib/textosDoRamo";
import Folha from "../../_suave/Folha";
import { SUAVE, brl } from "../../_suave/tokens";
import AbrirCaixaFolha from "../../_suave/caixa/AbrirCaixaFolha";
import CampoDinheiro from "../../_suave/caixa/CampoDinheiro";
import ResumoDoCaixa, { ListasDoCaixa, SeloDiferenca } from "../../_suave/caixa/ResumoDoCaixa";
import { avisarMudancaNoCaixa, useCaixa } from "../../_suave/caixa/useCaixa";
import { diferencaAoFechar, entrouPorForma, quemAbriu, tempoAberto, type DetalheDoCaixa } from "../../../lib/caixa";

const SUGESTOES = {
  sangria: ["Pagar fornecedor", "Levar ao banco", "Despesa da loja"],
  suprimento: ["Mais troco", "Dinheiro trazido de casa"],
} as const;

// Controle de caixa: abre com o troco, mostra o que entrou por forma de pagamento, entradas e retiradas avulsas,
// e fecha contando o dinheiro da gaveta. Venda só passa com o caixa aberto (a dona pode desligar essa regra).
export default function CaixaPage() {
  const { api, empresa } = useEmpresa();
  const { estado, carregando, recarregar } = useCaixa();
  const [abrindo, setAbrindo] = useState(false);
  const [movimento, setMovimento] = useState<"sangria" | "suprimento" | null>(null);
  const [fechando, setFechando] = useState(false);
  const [fechado, setFechado] = useState<DetalheDoCaixa | null>(null);
  const [erro, setErro] = useState<string | null>(null);

  const caixa = estado?.aberto ?? null;

  async function mudarRegra(exigir: boolean) {
    setErro(null);
    try {
      const r = await api("/caixa/configuracao", { method: "PUT", body: JSON.stringify({ exigirCaixaAberto: exigir }) });
      if (!r.ok) setErro("Não consegui mudar a regra. Só a dona do negócio pode mudar.");
      await recarregar();
    } catch {
      setErro("Não consegui mudar a regra. Tente de novo em alguns segundos.");
    }
  }

  return (
    <main className="mx-auto w-full max-w-4xl px-4 py-6 sm:px-6">
      <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Caixa</h1>
          <p className={`text-sm ${SUAVE.textoSuave}`}>Abra com o troco, acompanhe o dia e feche contando a gaveta.</p>
        </div>
        <div className="flex items-center gap-2">
          {!carregando && <span className={`${SUAVE.selo} ${caixa ? SUAVE.seloOk : SUAVE.seloNeutro}`}>{caixa ? "Aberto" : "Fechado"}</span>}
          <Link data-ajuda="caixa-historico" href="/caixa/historico" className={`${SUAVE.botaoSecundario} !py-2`}>
            Histórico
          </Link>
        </div>
      </div>

      {erro && (
        <p className={`${SUAVE.selo} ${SUAVE.seloErro} mb-3`} role="alert">
          {erro}
        </p>
      )}

      {carregando ? (
        <p className={SUAVE.textoSuave}>Carregando…</p>
      ) : !caixa ? (
        <section className={`${SUAVE.cartao} p-6 text-center`}>
          <p className="text-4xl" aria-hidden="true">
            💰
          </p>
          <h2 className="mt-2 text-lg font-bold">O caixa está fechado</h2>
          <p className={`mx-auto mt-1 max-w-sm text-sm ${SUAVE.textoSuave}`}>
            {estado?.exigirCaixaAberto === false ? "Hoje dá para vender sem abrir o caixa, mas abrindo você confere o dinheiro no fim do dia." : "Para registrar vendas, abra o caixa informando quanto tem de troco na gaveta."}
          </p>
          <button data-ajuda="caixa-abrir" type="button" onClick={() => setAbrindo(true)} className={`${SUAVE.botaoPrimario} mt-4 w-full sm:w-auto`}>
            Abrir caixa
          </button>
        </section>
      ) : (
        <div className="grid gap-3">
          <AvisoCaixaDeOutroDia naTelaDoCaixa aoFechar={() => setFechando(true)} />
          <section className={`${SUAVE.cartao} p-4`}>
            <p className={`text-sm ${SUAVE.textoSuave}`}>
              Aberto {tempoAberto(caixa.abertoEm)}
              {quemAbriu(caixa.abertoPor) ? ` por ${quemAbriu(caixa.abertoPor)}` : ""} · troco {brl(caixa.valorAbertura)}
            </p>
            {caixa.observacaoAbertura && <p className={`mt-1 text-sm ${SUAVE.textoFraco}`}>“{caixa.observacaoAbertura}”</p>}
            <div className="mt-3 grid grid-cols-3 gap-2 text-center">
              <div className="rounded-2xl bg-emerald-50 p-3 dark:bg-emerald-400/10">
                <p className="text-xs font-semibold text-emerald-900 dark:text-emerald-100">Entrou</p>
                <p className="text-base font-bold tabular-nums sm:text-lg">{brl(caixa.resumo.totalEntradas)}</p>
                <p className="mt-1 text-[11px] leading-tight text-emerald-900/80 dark:text-emerald-100/80">
                  Dinheiro {brl(entrouPorForma(caixa.resumo.recebidoPorForma, "Dinheiro"))}
                  <br />
                  Pix {brl(entrouPorForma(caixa.resumo.recebidoPorForma, "Pix"))}
                </p>
              </div>
              <div className="rounded-2xl bg-rose-50 p-3 dark:bg-rose-400/10">
                <p className="text-xs font-semibold text-rose-900 dark:text-rose-100">Saiu</p>
                <p className="text-base font-bold tabular-nums sm:text-lg">{brl(caixa.resumo.totalSaidas)}</p>
              </div>
              <div className="rounded-2xl bg-violet-50 p-3 dark:bg-violet-300/10">
                <p className="text-xs font-semibold text-violet-900 dark:text-violet-100">Na gaveta</p>
                <p className="text-base font-bold tabular-nums sm:text-lg">{brl(caixa.dinheiroEsperado)}</p>
              </div>
            </div>
            <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-3">
              <button data-ajuda="caixa-entrada" type="button" onClick={() => setMovimento("suprimento")} className={SUAVE.botaoSucesso}>
                + Pus dinheiro no caixa
              </button>
              <button data-ajuda="caixa-retirada" type="button" onClick={() => setMovimento("sangria")} className={SUAVE.botaoSecundario}>
                − Tirei dinheiro do caixa
              </button>
              <button data-ajuda="caixa-fechar" type="button" onClick={() => setFechando(true)} className={`${SUAVE.botaoPrimario} col-span-2 sm:col-span-1`}>
                Fechar caixa
              </button>
            </div>
          </section>
          <ResumoDoCaixa caixa={caixa} />
          <ListasDoCaixa caixa={caixa} />
        </div>
      )}

      {estado?.podeConfigurar && (
        <label data-ajuda="caixa-regra" className={`${SUAVE.cartao} mt-4 flex min-h-11 cursor-pointer items-start gap-3 p-4`}>
          <input type="checkbox" className="mt-0.5 h-5 w-5 accent-violet-500" checked={estado.exigirCaixaAberto} onChange={(e) => mudarRegra(e.target.checked)} />
          <span>
            <span className="block text-sm font-semibold">Só vender com o caixa aberto</span>
            <span className={`block text-xs ${SUAVE.textoFraco}`}>{regraDoCaixa(empresa?.modulos ?? [], empresa?.comandasHabilitadas ?? true)}</span>
          </span>
        </label>
      )}

      {abrindo && <AbrirCaixaFolha aoFechar={() => setAbrindo(false)} />}
      {movimento && caixa && <MovimentoFolha tipo={movimento} naGaveta={caixa.dinheiroEsperado} aoFechar={() => setMovimento(null)} />}
      {fechando && caixa && (
        <FecharFolha
          caixa={caixa}
          aoFechar={() => setFechando(false)}
          aoConcluir={(c) => {
            setFechando(false);
            setFechado(c);
          }}
        />
      )}
      {fechado && (
        <Folha titulo="Caixa fechado" subtitulo={`Aberto em ${new Date(fechado.abertoEm).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo", day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" })}`} aoFechar={() => setFechado(null)}>
          <p className="mb-3">
            <SeloDiferenca diferenca={fechado.diferenca} />
          </p>
          <ResumoDoCaixa caixa={fechado} />
          <button type="button" onClick={() => setFechado(null)} className={`${SUAVE.botaoSecundario} mt-4 w-full`}>
            Pronto
          </button>
        </Folha>
      )}
    </main>
  );
}

function MovimentoFolha({ tipo, naGaveta, aoFechar }: { tipo: "sangria" | "suprimento"; naGaveta: number; aoFechar: () => void }) {
  const { api } = useEmpresa();
  const [valor, setValor] = useState(0);
  const [descricao, setDescricao] = useState("");
  const [ocupado, setOcupado] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const retirada = tipo === "sangria";

  async function salvar(e: React.FormEvent) {
    e.preventDefault();
    if (valor <= 0) return setErro("Informe o valor.");
    if (!descricao.trim()) return setErro("Escreva o motivo.");
    setOcupado(true);
    setErro(null);
    try {
      const r = await api("/caixa/movimentos", { method: "POST", body: JSON.stringify({ tipo, valor, descricao }) });
      if (!r.ok) {
        const corpo = await r.json().catch(() => null);
        setErro(corpo?.mensagem ?? "Não consegui salvar. Tente de novo.");
        return;
      }
      avisarMudancaNoCaixa();
      aoFechar();
    } catch {
      setErro("Não consegui salvar. Tente de novo em alguns segundos.");
    } finally {
      setOcupado(false);
    }
  }

  return (
    <Folha titulo={retirada ? "Tirei dinheiro do caixa" : "Pus dinheiro no caixa"} subtitulo={retirada ? `Para pagar algo ou levar ao banco. Na gaveta agora: ${brl(naGaveta)}` : "Dinheiro que entra sem ser venda, como mais troco. Venda se registra em Vender."} aoFechar={aoFechar}>
      <form onSubmit={salvar} className="grid gap-4">
        <CampoDinheiro id="valor-movimento" rotulo="Valor" valor={valor} aoMudar={setValor} autoFocus />
        <div>
          <label htmlFor="motivo-movimento" className={SUAVE.rotulo}>
            Motivo
          </label>
          <input id="motivo-movimento" maxLength={200} className={SUAVE.campo} value={descricao} onChange={(e) => setDescricao(e.target.value)} placeholder={retirada ? "Ex.: pagar o gás" : "Ex.: mais moedas"} />
          <div className="mt-2 flex flex-wrap gap-2">
            {SUGESTOES[tipo].map((s) => (
              <button key={s} type="button" onClick={() => setDescricao(s)} className={descricao === s ? SUAVE.chipAtivo : SUAVE.chip}>
                {s}
              </button>
            ))}
          </div>
        </div>
        {erro && (
          <p className={`${SUAVE.selo} ${SUAVE.seloErro}`} role="alert">
            {erro}
          </p>
        )}
        <button type="submit" disabled={ocupado} className={retirada ? SUAVE.botaoPrimario : SUAVE.botaoSucesso}>
          {ocupado ? "Salvando…" : retirada ? "Salvar o que tirei" : "Salvar o que pus"}
        </button>
      </form>
    </Folha>
  );
}

function FecharFolha({ caixa, aoFechar, aoConcluir }: { caixa: DetalheDoCaixa; aoFechar: () => void; aoConcluir: (c: DetalheDoCaixa) => void }) {
  const { api } = useEmpresa();
  const [contado, setContado] = useState(caixa.dinheiroEsperado);
  const [observacao, setObservacao] = useState("");
  const [ocupado, setOcupado] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const diferenca = diferencaAoFechar(contado, caixa.dinheiroEsperado);

  async function fechar(e: React.FormEvent) {
    e.preventDefault();
    setOcupado(true);
    setErro(null);
    try {
      const r = await api("/caixa/fechar", { method: "POST", body: JSON.stringify({ valorContado: contado, observacao }) });
      const corpo = await r.json().catch(() => null);
      if (!r.ok) {
        setErro(corpo?.mensagem ?? "Não consegui fechar o caixa. Tente de novo.");
        return;
      }
      avisarMudancaNoCaixa();
      aoConcluir(corpo as DetalheDoCaixa);
    } catch {
      setErro("Não consegui fechar o caixa. Tente de novo em alguns segundos.");
    } finally {
      setOcupado(false);
    }
  }

  return (
    <Folha titulo="Fechar caixa" subtitulo="Conte o dinheiro da gaveta" aoFechar={aoFechar}>
      <form onSubmit={fechar} className="grid gap-4">
        <ResumoDoCaixa caixa={caixa} />
        <CampoDinheiro id="valor-contado" rotulo="Dinheiro contado na gaveta" valor={contado} aoMudar={setContado} ajuda="caixa-contado" />
        <p data-ajuda="caixa-diferenca">
          <SeloDiferenca diferenca={diferenca} />
        </p>
        <div>
          <label htmlFor="obs-fechamento" className={SUAVE.rotulo}>
            Recado (opcional)
          </label>
          <textarea id="obs-fechamento" rows={2} maxLength={500} className={SUAVE.campo} value={observacao} onChange={(e) => setObservacao(e.target.value)} placeholder="Ex.: faltou troco de R$ 5" />
        </div>
        {erro && (
          <p className={`${SUAVE.selo} ${SUAVE.seloErro}`} role="alert">
            {erro}
          </p>
        )}
        <button type="submit" disabled={ocupado} className={SUAVE.botaoPrimario}>
          {ocupado ? "Fechando…" : "Fechar caixa"}
        </button>
      </form>
    </Folha>
  );
}
