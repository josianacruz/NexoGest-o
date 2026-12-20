"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { linkCurto } from "../../../lib/chic";
import { artePng, baixarPng, compartilharImagem, podeCompartilharImagem } from "../../../lib/exportarArte";
import { reduzirImagem } from "../../../lib/imagem";
import { separarNomeEslogan } from "../../../lib/modulos";
import { lerPreco } from "../../../lib/promocao";
import { corpoDeAtualizacao, itensDoCardapio, tipoDoItem, type ItemDoCardapio, type TipoItem } from "../../../lib/cardapioComidas";
import ArteCardapioChic from "../arte-chic/ArteCardapioChic";
import { PreviewEscalado, useLinksDaLoja, useQr } from "../arte-chic/comum";
import { useLogoDaLoja } from "../arte-chic/useLogoDaLoja";
import { useEmpresa } from "../EmpresaContext";
import Folha from "../Folha";
import { SUAVE, brl } from "../tokens";

const formVazio = { tipo: "Comida" as TipoItem, nome: "", preco: "", fotoUrl: "" };

// Comidas e bebidas do salão: cadastra em poucos toques, a cliente vê na página de agendar e a dona manda a arte.
export default function CardapioDeComidas() {
  const { empresa, api } = useEmpresa();
  const links = useLinksDaLoja();
  const qr = useQr(links.agendar || "https://nexogestao");
  const { logo } = useLogoDaLoja();
  const [todos, setTodos] = useState<ItemDoCardapio[] | null>(null);
  const [editando, setEditando] = useState<ItemDoCardapio | "novo" | null>(null);
  const [form, setForm] = useState(formVazio);
  const [salvando, setSalvando] = useState(false);
  const [gerando, setGerando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const [aviso, setAviso] = useState<string | null>(null);
  const [podeCompartilhar, setPodeCompartilhar] = useState(false);
  const arteRef = useRef<HTMLDivElement>(null);
  const temProdutos = !!empresa?.modulos.includes("Produtos");

  async function carregar() {
    try {
      const r = await api("/produtos");
      if (r.ok) setTodos(await r.json());
      else setTodos([]);
    } catch {
      setTodos([]);
    }
  }

  useEffect(() => {
    if (empresa && temProdutos) carregar();
    setPodeCompartilhar(typeof navigator !== "undefined" && typeof navigator.share === "function");
  }, [empresa?.id, temProdutos]);

  const itens = useMemo(() => itensDoCardapio(todos ?? []), [todos]);
  const nome = useMemo(() => separarNomeEslogan(empresa?.nome ?? ""), [empresa?.nome]);

  function abrir(i: ItemDoCardapio | "novo") {
    setErro(null);
    setEditando(i);
    setForm(i === "novo" ? formVazio : { tipo: tipoDoItem(i.categoria) ?? "Comida", nome: i.nome, preco: i.preco.toFixed(2).replace(".", ","), fotoUrl: i.fotoUrl ?? "" });
  }

  async function escolherFoto(e: React.ChangeEvent<HTMLInputElement>) {
    const arquivo = e.target.files?.[0];
    e.target.value = "";
    if (!arquivo) return;
    try {
      const r = await reduzirImagem(arquivo);
      setForm((f) => ({ ...f, fotoUrl: r.dataUrl }));
    } catch (err) {
      setErro(err instanceof Error ? err.message : "Não consegui abrir essa foto.");
    }
  }

  async function salvar(e: React.FormEvent) {
    e.preventDefault();
    if (!editando || salvando) return;
    const preco = lerPreco(form.preco);
    if (form.nome.trim().length < 2) return setErro("Escreva o nome.");
    if (preco === null) return setErro("Escreva o preço, por exemplo 8,00.");
    setSalvando(true);
    setErro(null);
    try {
      const r =
        editando === "novo"
          ? await api("/produtos", { method: "POST", body: JSON.stringify({ nome: form.nome.trim(), categoria: form.tipo, preco, custo: 0, estoque: 0, estoqueMinimo: 0, fotoUrl: form.fotoUrl || null }) })
          : await api(`/produtos/${editando.id}`, { method: "PUT", body: JSON.stringify(corpoDeAtualizacao(editando, { nome: form.nome.trim(), tipo: form.tipo, preco, fotoUrl: form.fotoUrl || null })) });
      if (!r.ok) {
        const d = await r.json().catch(() => null);
        return setErro(d?.mensagem ?? "Não consegui salvar.");
      }
      setEditando(null);
      await carregar();
    } catch {
      setErro("Não consegui salvar. Tente de novo.");
    } finally {
      setSalvando(false);
    }
  }

  async function tirar() {
    if (!editando || editando === "novo" || salvando) return;
    setSalvando(true);
    try {
      const r = await api(`/produtos/${editando.id}`, { method: "PUT", body: JSON.stringify(corpoDeAtualizacao(editando, { ativo: false })) });
      if (r.ok) {
        setEditando(null);
        await carregar();
      } else setErro("Não consegui tirar do cardápio.");
    } finally {
      setSalvando(false);
    }
  }

  const mensagem = () => `Oi! Veja o nosso cardápio de comidas e bebidas 🥤${links.agendar ? `\n\nE já escolha o seu horário por aqui:\n${links.agendar}` : ""}`;

  async function gerar(compartilhar: boolean) {
    if (!arteRef.current) return;
    setGerando(true);
    setAviso(null);
    try {
      const blob = await artePng(arteRef.current, 1080);
      if (compartilhar && podeCompartilharImagem(blob, "cardapio.png")) await compartilharImagem(blob, "cardapio", mensagem());
      else {
        baixarPng(blob, "cardapio");
        setAviso("Imagem baixada. É só mandar ou imprimir.");
      }
    } catch (e) {
      if (!(e instanceof DOMException && e.name === "AbortError")) setErro(e instanceof Error ? e.message : "Não consegui gerar a imagem.");
    } finally {
      setGerando(false);
    }
  }

  if (!empresa) return null;
  if (!temProdutos)
    return <p className={`${SUAVE.cartao} p-5 text-sm ${SUAVE.textoSuave}`}>O cardápio de comidas e bebidas ainda não está ligado neste salão. Peça para ligar e ele aparece aqui.</p>;

  const linkZap = `https://wa.me/?text=${encodeURIComponent(mensagem())}`;

  return (
    <div className="grid gap-5 lg:grid-cols-[1fr_380px]">
      <section className={`${SUAVE.cartao} grid min-w-0 content-start gap-3 p-5`}>
        <div className="flex items-center justify-between gap-2">
          <h2 className="font-semibold">Comidas e bebidas</h2>
          <button type="button" onClick={() => abrir("novo")} className={`${SUAVE.botaoPrimario} !min-h-0 !py-2 text-sm`}>
            + Adicionar
          </button>
        </div>
        {todos === null ? (
          <p className={`text-sm ${SUAVE.textoFraco}`}>Carregando…</p>
        ) : itens.length === 0 ? (
          <p className={`text-sm ${SUAVE.textoSuave}`}>Nada no cardápio ainda. Toque em Adicionar: nome, preço e, se quiser, uma foto.</p>
        ) : (
          <ul className="grid gap-1">
            {itens.map((i) => (
              <li key={i.id}>
                <button type="button" onClick={() => abrir(i)} className="flex w-full items-center gap-3 rounded-2xl px-2 py-2 text-left hover:bg-slate-50 dark:hover:bg-slate-700/50">
                  {i.fotoUrl ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={i.fotoUrl} alt="" className="h-11 w-11 shrink-0 rounded-xl object-cover" />
                  ) : (
                    <span className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-slate-100 text-xl dark:bg-slate-700" aria-hidden="true">
                      {tipoDoItem(i.categoria) === "Bebida" ? "🥤" : "🍰"}
                    </span>
                  )}
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-semibold">{i.nome}</span>
                    <span className={`block text-xs ${SUAVE.textoSuave}`}>{tipoDoItem(i.categoria)}</span>
                  </span>
                  <span className="shrink-0 font-semibold">{brl(i.preco)}</span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>

      <div className="order-first grid min-w-0 content-start gap-3 lg:order-none">
        <PreviewEscalado larguraArte={360}>
          <ArteCardapioChic
            ref={arteRef}
            d={{
              nomeSalao: nome.nome || "Seu salão",
              slogan: nome.slogan,
              logoUrl: logo?.url,
              titulo: "Cardápio",
              servicos: itens.map((i) => ({ id: i.id, nome: i.nome, preco: i.preco, duracaoMinutos: 0 })),
              mostrarDuracao: false,
              link: linkCurto(links.agendar),
              qrDataUrl: qr,
            }}
          />
        </PreviewEscalado>
        <a href={linkZap} target="_blank" rel="noopener noreferrer" className={`${SUAVE.botaoSucesso} text-base`}>
          💬 Enviar pelo WhatsApp
        </a>
        <div className={`grid gap-2 ${podeCompartilhar ? "grid-cols-2" : "grid-cols-1"}`}>
          <button type="button" disabled={gerando || itens.length === 0} onClick={() => gerar(false)} className={`${SUAVE.botaoSecundario} !min-h-0 !py-2.5 text-sm`}>
            {gerando ? "⏳" : "🖼️"} Baixar imagem
          </button>
          {podeCompartilhar && (
            <button type="button" disabled={gerando || itens.length === 0} onClick={() => gerar(true)} className={`${SUAVE.botaoSecundario} !min-h-0 !py-2.5 text-sm`}>
              📲 Compartilhar
            </button>
          )}
        </div>
        <p className={`text-xs ${SUAVE.textoSuave}`}>A cliente também vê o cardápio na página de agendar.</p>
        {erro && !editando && (
          <p role="alert" className={`rounded-2xl p-3 text-sm ${SUAVE.seloErro}`}>
            {erro}
          </p>
        )}
        {aviso && (
          <p role="status" className={`rounded-2xl p-3 text-sm ${SUAVE.seloOk}`}>
            {aviso}
          </p>
        )}
      </div>

      {editando && (
        <Folha titulo={editando === "novo" ? "Novo item" : "Editar item"} aoFechar={() => setEditando(null)}>
          <form onSubmit={salvar} className="grid gap-4 px-5 pb-5 pt-3">
            <div className="flex gap-2" role="radiogroup" aria-label="Tipo">
              {(["Comida", "Bebida"] as TipoItem[]).map((t) => (
                <button key={t} type="button" role="radio" aria-checked={form.tipo === t} onClick={() => setForm({ ...form, tipo: t })} className={form.tipo === t ? SUAVE.chipAtivo : SUAVE.chip}>
                  {t === "Comida" ? "🍰 Comida" : "🥤 Bebida"}
                </button>
              ))}
            </div>
            <div className="grid grid-cols-[1fr_7rem] gap-3">
              <div className="min-w-0">
                <label htmlFor="item-nome" className={SUAVE.rotulo}>
                  Nome
                </label>
                <input id="item-nome" className={`${SUAVE.campo} min-w-0`} value={form.nome} onChange={(e) => setForm({ ...form, nome: e.target.value })} maxLength={60} placeholder="Ex.: Café" autoFocus />
              </div>
              <div className="min-w-0">
                <label htmlFor="item-preco" className={SUAVE.rotulo}>
                  Preço
                </label>
                <input id="item-preco" className={`${SUAVE.campo} min-w-0`} inputMode="decimal" value={form.preco} onChange={(e) => setForm({ ...form, preco: e.target.value.replace(/[^\d,.]/g, "") })} placeholder="R$" />
              </div>
            </div>
            <div className="flex items-center gap-3">
              {form.fotoUrl && (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={form.fotoUrl} alt="" className="h-14 w-14 rounded-xl object-cover" />
              )}
              <label className={`${SUAVE.botaoSecundario} cursor-pointer !min-h-0 !py-2 text-sm`}>
                📷 {form.fotoUrl ? "Trocar foto" : "Foto (opcional)"}
                <input type="file" accept="image/*" className="sr-only" onChange={escolherFoto} />
              </label>
              {form.fotoUrl && (
                <button type="button" onClick={() => setForm({ ...form, fotoUrl: "" })} className="text-sm font-semibold underline">
                  Tirar
                </button>
              )}
            </div>
            {erro && (
              <p role="alert" className={`rounded-2xl p-3 text-sm ${SUAVE.seloErro}`}>
                {erro}
              </p>
            )}
            <button type="submit" disabled={salvando} className={SUAVE.botaoPrimario}>
              {salvando ? "Salvando…" : "Salvar"}
            </button>
            {editando !== "novo" && (
              <button type="button" disabled={salvando} onClick={tirar} className={SUAVE.botaoSecundario}>
                Tirar do cardápio
              </button>
            )}
          </form>
        </Folha>
      )}
    </div>
  );
}
