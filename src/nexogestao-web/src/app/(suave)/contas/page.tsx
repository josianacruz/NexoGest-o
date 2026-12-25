"use client";
import PorQueDesligado from "../../_components/PorQueDesligado";

import { useEffect, useMemo, useState } from "react";
import { iniciarAtualizacao } from "../../../lib/atualizarSozinho";
import { itensDoCardapio, type ItemDoCardapio } from "../../../lib/cardapioComidas";
import { FORMAS_DE_PAGAR, ordenarContas, resumoDoDia, type ContaDoDia } from "../../../lib/contasDoSalao";
import { useEmpresa } from "../../_suave/EmpresaContext";
import Folha from "../../_suave/Folha";
import AvisoCaixaFechado from "../../_suave/caixa/AvisoCaixaFechado";
import { useCaixa } from "../../_suave/caixa/useCaixa";
import { SUAVE, brl, horaDoAgendamento } from "../../_suave/tokens";
import PixNaHora from "../../_suave/pix/PixNaHora";
import PixPeloWhatsApp from "../../_suave/pix/PixPeloWhatsApp";
import CampoDesconto from "../../_components/CampoDesconto";
import { calcularDescontoNoTotal, type TipoDesconto } from "../../../lib/desconto";

// Contas de hoje do salão. Cada horário já tem a conta aberta; os pedidos do celular entram sozinhos.
// "Fechar conta": um toque em como a cliente pagou e pronto, vai para os Relatórios e dá baixa no estoque.
export default function ContasPage() {
  const { empresa, api } = useEmpresa();
  const [contas, setContas] = useState<ContaDoDia[] | null>(null);
  const [cardapio, setCardapio] = useState<ItemDoCardapio[]>([]);
  const [fechando, setFechando] = useState<number | null>(null);
  const [somandoEm, setSomandoEm] = useState<ContaDoDia | null>(null);
  const [novaAberta, setNovaAberta] = useState(false);
  const [nomeNova, setNomeNova] = useState("");
  const [ocupado, setOcupado] = useState(false);
  // Desconto na conta que está fechando: em R$, em % ou o valor final que vai cobrar.
  const [descontoTexto, setDescontoTexto] = useState("");
  const [tipoDesconto, setTipoDesconto] = useState<TipoDesconto>("R$");
  const [erro, setErro] = useState<string | null>(null);
  const temProdutos = !!empresa?.modulos.includes("Produtos");
  const { liberado: caixaLiberado } = useCaixa();

  async function carregar() {
    try {
      const r = await api("/contas/hoje");
      if (r.ok) setContas(await r.json());
    } catch {
      /* sem rede: mostra o que já tinha */
    }
  }

  useEffect(() => {
    if (!empresa) return;
    carregar();
    if (temProdutos)
      api("/produtos")
        .then((r) => (r.ok ? r.json() : []))
        .then((l) => setCardapio(itensDoCardapio(l)))
        .catch(() => setCardapio([]));
    return iniciarAtualizacao(() => carregar(), 30_000);
  }, [empresa?.id, temProdutos]);

  const lista = useMemo(() => ordenarContas(contas ?? []), [contas]);
  const resumo = useMemo(() => resumoDoDia(contas ?? []), [contas]);

  async function acao(fazer: () => Promise<Response>, falha: string) {
    setOcupado(true);
    setErro(null);
    try {
      const r = await fazer();
      if (!r.ok) {
        const corpo = await r.json().catch(() => null);
        setErro(corpo?.mensagem ?? falha);
        return false;
      }
      await carregar();
      return true;
    } catch {
      setErro(falha);
      return false;
    } finally {
      setOcupado(false);
    }
  }

  const contaFechando = lista.find((c) => c.id === fechando) ?? null;
  const descontoDaConta = calcularDescontoNoTotal(contaFechando?.total ?? 0, descontoTexto, tipoDesconto);
  const totalComDesconto = Math.round(((contaFechando?.total ?? 0) - descontoDaConta.desconto) * 100) / 100;

  function abrirFechamento(id: number | null) {
    setFechando(id);
    setDescontoTexto("");
    setTipoDesconto("R$");
  }

  const fechar = (c: ContaDoDia, forma: string) =>
    acao(
      () =>
        api(`/contas/${c.id}/fechar`, {
          method: "POST",
          body: JSON.stringify({ formaPagamento: forma, desconto: descontoDaConta.desconto > 0 ? descontoDaConta.desconto : null }),
        }),
      "Não consegui fechar a conta. Tente de novo.",
    ).then((ok) => ok && abrirFechamento(null));

  const somar = (c: ContaDoDia, produtoId: number) =>
    acao(() => api(`/contas/${c.id}/itens`, { method: "POST", body: JSON.stringify({ produtoId, quantidade: 1 }) }), "Não consegui pôr o item na conta.");

  const tirar = (c: ContaDoDia, itemId: number) => acao(() => api(`/contas/${c.id}/itens/${itemId}`, { method: "DELETE" }), "Não consegui tirar o item.");

  async function criarNova(e: React.FormEvent) {
    e.preventDefault();
    const ok = await acao(() => api("/contas", { method: "POST", body: JSON.stringify({ nome: nomeNova }) }), "Não consegui abrir a conta.");
    if (ok) {
      setNovaAberta(false);
      setNomeNova("");
    }
  }

  return (
    <main className="mx-auto w-full max-w-3xl px-4 py-6 sm:px-6">
      <div className="mb-4 flex items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Contas de hoje</h1>
          <p className={`text-sm ${SUAVE.textoSuave}`}>
            {contas === null ? "Carregando…" : `${resumo.abertas} ${resumo.abertas === 1 ? "aberta" : "abertas"} · recebido hoje ${brl(resumo.recebido)}`}
          </p>
        </div>
        <button data-ajuda="conta-nova" type="button" className={SUAVE.botaoPrimario} onClick={() => setNovaAberta(true)}>
          + Nova conta
        </button>
      </div>

      <AvisoCaixaFechado mostrar={!caixaLiberado} oQue="fechar contas" />

      {erro && (
        <p className={`${SUAVE.selo} ${SUAVE.seloErro} mb-3`} role="alert">
          {erro}
        </p>
      )}

      {contas !== null && lista.length === 0 && <p className={`py-8 text-center text-sm ${SUAVE.textoSuave}`}>Nenhum horário hoje. Quem chegar sem horário entra por &quot;Nova conta&quot;.</p>}

      <ul className="grid gap-3">
        {lista.map((c) => (
          <li key={c.id} className={`${SUAVE.cartao} p-4 ${c.fechada ? "opacity-70" : ""}`}>
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <p className="truncate font-semibold">{c.nome}</p>
                <p className={`text-xs ${SUAVE.textoFraco}`}>{c.agendamentoId ? `${horaDoAgendamento(c.hora)} · ${c.servicoNome}` : "Sem horário"}</p>
              </div>
              <p className="shrink-0 text-lg font-bold">{brl(c.total)}</p>
            </div>

            <ul className={`mt-2 grid gap-1 text-sm ${SUAVE.textoSuave}`}>
              {c.servicoNome && c.valorServico > 0 && (
                <li className="flex justify-between gap-2">
                  <span>{c.servicoNome}</span>
                  <span>{brl(c.valorServico)}</span>
                </li>
              )}
              {c.itens.map((i) => (
                <li key={i.id} className="flex items-center justify-between gap-2">
                  <span className="min-w-0 truncate">
                    {i.quantidade}x {i.nome}
                  </span>
                  <span className="flex items-center gap-2">
                    {brl(i.quantidade * i.precoUnitario)}
                    {!c.fechada && (
                      <button type="button" aria-label={`Tirar um ${i.nome}`} disabled={ocupado} onClick={() => tirar(c, i.id)} className={`${SUAVE.botaoPequeno} ${SUAVE.botaoSecundario} !min-h-8 !px-2`}>
                        −
                      </button>
                    )}
                  </span>
                </li>
              ))}
            </ul>

            {c.fechada ? (
              <p className={`mt-3 ${SUAVE.selo} ${SUAVE.seloOk}`}>Paga · {c.formaPagamento}</p>
            ) : fechando === c.id ? (
              <div className="mt-3">
                <div className="mb-3">
                  <CampoDesconto
                    id={`conta-desconto-${c.id}`}
                    texto={descontoTexto}
                    tipo={tipoDesconto}
                    erro={descontoDaConta.erro}
                    desconto={descontoDaConta.desconto}
                    aoMudarTexto={setDescontoTexto}
                    aoMudarTipo={setTipoDesconto}
                    classeBotao={SUAVE.chip}
                    classeBotaoAtivo={SUAVE.chipAtivo}
                  />
                </div>
                <p className="mb-2 text-sm font-semibold">Como ela pagou {brl(totalComDesconto)}?</p>
                <div className="mb-2">
                  <PixNaHora valor={totalComDesconto} referencia={`CONTA${c.id}`} />
                </div>
                <div className="mb-2">
                  <PixPeloWhatsApp
                    valor={descontoDaConta.erro ? 0 : totalComDesconto}
                    referencia={`CONTA${c.id}`}
                    assunto="atendimento"
                    para={{ id: c.clienteId ?? null, nome: c.nome, telefone: c.telefone ?? null }}
                    aoSalvarTelefone={(clienteId, telefone) =>
                      setContas((atual) => atual?.map((x) => (x.clienteId === clienteId ? { ...x, telefone } : x)) ?? atual)
                    }
                  />
                </div>
                <div className="flex flex-wrap gap-2">
                  {FORMAS_DE_PAGAR.map((f) => (
                    <button key={f.valor} type="button" disabled={ocupado || !!descontoDaConta.erro} className={SUAVE.chip} onClick={() => fechar(c, f.valor)}>
                      {f.rotulo}
                    </button>
                  ))}
                  <button type="button" className={`${SUAVE.botaoPequeno} ${SUAVE.textoFraco}`} onClick={() => abrirFechamento(null)}>
                    Voltar
                  </button>
                </div>
              </div>
            ) : (
              <div className="mt-3 flex flex-wrap gap-2">
                <button data-ajuda="conta-fechar" type="button" className={SUAVE.botaoSucesso} onClick={() => abrirFechamento(c.id)}>
                  Fechar conta
                </button>
                {cardapio.length > 0 && (
                  <button type="button" className={SUAVE.botaoSecundario} onClick={() => setSomandoEm(c)}>
                    + Comida ou bebida
                  </button>
                )}
              </div>
            )}
          </li>
        ))}
      </ul>

      {somandoEm && (
        <Folha titulo={`Pôr na conta de ${somandoEm.nome}`} subtitulo="Cada toque põe um" aoFechar={() => setSomandoEm(null)}>
          <ul className="grid gap-2 px-5 pb-5 pt-3">
            {cardapio.map((p) => (
              <li key={p.id}>
                <button type="button" disabled={ocupado} onClick={() => somar(somandoEm, p.id)} className={`${SUAVE.cartaoClicavel} flex w-full items-center justify-between gap-3 p-3 text-left`}>
                  <span className="min-w-0 truncate">{p.nome}</span>
                  <span className="shrink-0 font-semibold">+ {brl(p.preco)}</span>
                </button>
              </li>
            ))}
          </ul>
        </Folha>
      )}

      {novaAberta && (
        <Folha titulo="Nova conta" subtitulo="Para quem chegou sem horário" aoFechar={() => setNovaAberta(false)}>
          <form onSubmit={criarNova} className="grid gap-3 px-5 pb-5 pt-3">
            <label htmlFor="nome-conta" className={SUAVE.rotulo}>
              Nome da cliente
            </label>
            <input id="nome-conta" className={SUAVE.campo} value={nomeNova} onChange={(e) => setNomeNova(e.target.value)} maxLength={120} autoFocus />
            <button type="submit" disabled={ocupado || !nomeNova.trim()} className={SUAVE.botaoPrimario}>
              Abrir conta
            </button>
            {!ocupado && <PorQueDesligado motivo={nomeNova.trim() ? null : "Falta o nome de quem chegou."} />}
          </form>
        </Folha>
      )}
    </main>
  );
}
