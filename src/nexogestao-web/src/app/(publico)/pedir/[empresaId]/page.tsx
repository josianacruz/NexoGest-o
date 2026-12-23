"use client";

import { useEffect, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import { brl } from "../../../../lib/chic";
import { separarNomeEslogan } from "../../../../lib/modulos";
import { textoDasFaixas, totalComFaixas } from "../../../../lib/combos";
import {
  NOMES_DOS_MODOS,
  corpoDoPedido,
  modosAceitos,
  mudarQuantidade,
  oQueFalta,
  porCategoria,
  totalDoPedido,
  type CardapioOnline,
  type DadosDoCliente,
  type Quantidades,
} from "../../../../lib/pedidoOnline";
import { E } from "../../_estilo";
import { buscarCardapioOnline, enviarPedidoOnline } from "../../_pedidoOnline";

const CHAVE_CLIENTE = "nexo_cliente_pedido"; // nome, celular e endereço ficam só neste aparelho

// Cardápio da lanchonete, restaurante ou bar: o cliente escolhe com + e −, diz como quer receber e manda.
// Depois abre a página do pedido, onde paga o Pix (se a loja cadastrou) e acompanha.
export default function PedirPage() {
  const params = useParams();
  const router = useRouter();
  const empresaId = Number(params.empresaId);
  // A mesa pode vir no QR Code colado na mesa: /pedir/7?mesa=4
  const [cardapio, setCardapio] = useState<CardapioOnline | null>(null);
  const [fechada, setFechada] = useState<string | null>(null);
  const [qtd, setQtd] = useState<Quantidades>({});
  const [dados, setDados] = useState<DadosDoCliente>({ nome: "", celular: "", modo: null, mesa: "", endereco: "", observacao: "", pagarPorPix: true });
  const [abrirForm, setAbrirForm] = useState(false);
  const [enviando, setEnviando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);

  useEffect(() => {
    let vivo = true;
    buscarCardapioOnline(empresaId).then((r) => {
      if (!vivo) return;
      if (!r.ok) return setFechada(r.mensagem);
      setCardapio(r.dados);
      const modos = modosAceitos(r.dados.modos);
      const mesa = new URLSearchParams(window.location.search).get("mesa")?.slice(0, 10) ?? "";
      let salvo: Partial<DadosDoCliente> = {};
      try {
        salvo = JSON.parse(localStorage.getItem(CHAVE_CLIENTE) ?? "{}") ?? {};
      } catch {
        /* nada guardado */
      }
      setDados((d) => ({
        ...d,
        nome: String(salvo.nome ?? "").slice(0, 80),
        celular: String(salvo.celular ?? "").slice(0, 20),
        endereco: String(salvo.endereco ?? "").slice(0, 200),
        mesa,
        modo: mesa && modos.includes("NoLocal") ? "NoLocal" : modos.length === 1 ? modos[0] : null,
        pagarPorPix: r.dados.temPix,
      }));
    });
    return () => {
      vivo = false;
    };
  }, [empresaId]);

  if (fechada)
    return (
      <main className="mx-auto max-w-lg px-5 py-12">
        <div className={`${E.cartao} p-6 text-center`}>
          <p className={`${E.titulo} text-2xl ${E.texto}`}>Pedidos fechados</p>
          <p className={`mt-2 ${E.suave}`}>{fechada}</p>
        </div>
      </main>
    );

  if (!cardapio)
    return (
      <main className="mx-auto max-w-lg px-5 py-12">
        <p className={`text-center ${E.suave}`}>Abrindo o cardápio…</p>
      </main>
    );

  const { nome: nomeLoja, slogan } = separarNomeEslogan(cardapio.loja.nome);
  const modos = modosAceitos(cardapio.modos);
  const total = totalDoPedido(qtd, cardapio.itens, (i, q) => totalComFaixas(i.preco, i.faixasPreco, q));
  const mudar = (campo: keyof DadosDoCliente, valor: string | boolean) => setDados((d) => ({ ...d, [campo]: valor }));

  async function enviar() {
    if (!cardapio) return;
    const falta = oQueFalta(dados, total.unidades);
    if (falta) return setErro(falta);
    setEnviando(true);
    setErro(null);
    const r = await enviarPedidoOnline(empresaId, corpoDoPedido(qtd, cardapio.itens, dados));
    if (!r.ok) {
      setEnviando(false);
      return setErro(r.mensagem);
    }
    try {
      localStorage.setItem(CHAVE_CLIENTE, JSON.stringify({ nome: dados.nome.trim(), celular: dados.celular.trim(), endereco: dados.endereco.trim() }));
    } catch {
      /* aparelho sem espaço */
    }
    router.push(`/pedido/${r.dados.codigo}`);
  }

  return (
    <main className="mx-auto max-w-lg px-5 pb-40 pt-8">
      <header className="mb-6 text-center">
        <h1 className={`${E.titulo} text-3xl ${E.texto}`}>{nomeLoja}</h1>
        {slogan && <p className={`mt-1 ${E.suave}`}>{slogan}</p>}
        {cardapio.aviso && <p className={`mt-3 ${E.ok}`}>{cardapio.aviso}</p>}
      </header>

      {cardapio.itens.length === 0 && <p className={`text-center ${E.suave}`}>O cardápio está vazio agora.</p>}

      {porCategoria(cardapio.itens).map(([grupo, itens]) => (
        <section key={grupo} className="mb-6">
          <h2 className={`mb-3 text-sm font-semibold uppercase tracking-wide ${E.dourado}`}>{grupo}</h2>
          <ul className="space-y-3">
            {itens.map((i) => {
              const q = qtd[i.id] ?? 0;
              return (
                <li key={i.id} className={`${E.cartao} flex items-center gap-3 p-3`}>
                  {i.fotoUrl ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={i.fotoUrl} alt="" className="h-16 w-16 shrink-0 rounded-2xl object-cover" loading="lazy" />
                  ) : null}
                  <div className="min-w-0 flex-1">
                    <p className={`font-semibold ${E.texto}`}>{i.nome}</p>
                    <p className={E.suave}>{i.faixasPreco?.length ? textoDasFaixas(i.preco, i.faixasPreco) : brl(i.preco)}</p>
                  </div>
                  <div className="flex items-center gap-2">
                    {q > 0 && (
                      <>
                        <button type="button" aria-label={`Tirar um ${i.nome}`} className={`${E.chip} w-12`} onClick={() => setQtd((a) => mudarQuantidade(a, i.id, -1))}>
                          −
                        </button>
                        <span className={`w-6 text-center font-semibold ${E.texto}`}>{q}</span>
                      </>
                    )}
                    <button type="button" aria-label={`Pôr um ${i.nome}`} className={`${E.chipAtivo} w-12`} onClick={() => setQtd((a) => mudarQuantidade(a, i.id, 1))}>
                      +
                    </button>
                  </div>
                </li>
              );
            })}
          </ul>
        </section>
      ))}

      {abrirForm && total.unidades > 0 && (
        <section className={`${E.cartao} space-y-4 p-5`}>
          <h2 className={`${E.titulo} text-xl ${E.texto}`}>Quase lá</h2>
          <div>
            <label className={E.rotulo} htmlFor="nome">Seu nome</label>
            <input id="nome" className={E.campo} value={dados.nome} maxLength={80} autoComplete="name" onChange={(e) => mudar("nome", e.target.value)} />
          </div>
          <div>
            <span className={E.rotulo}>Como quer receber?</span>
            <div className="flex flex-wrap gap-2">
              {modos.map((m) => (
                <button key={m} type="button" className={dados.modo === m ? E.chipAtivo : E.chip} onClick={() => mudar("modo", m)}>
                  {NOMES_DOS_MODOS[m]}
                </button>
              ))}
            </div>
          </div>
          {dados.modo === "NoLocal" && (
            <div>
              <label className={E.rotulo} htmlFor="mesa">Número da mesa (se tiver)</label>
              <input id="mesa" className={E.campo} value={dados.mesa} maxLength={10} inputMode="numeric" onChange={(e) => mudar("mesa", e.target.value)} />
            </div>
          )}
          {dados.modo === "Entrega" && (
            <div>
              <label className={E.rotulo} htmlFor="endereco">Endereço da entrega</label>
              <input id="endereco" className={E.campo} value={dados.endereco} maxLength={200} autoComplete="street-address" onChange={(e) => mudar("endereco", e.target.value)} />
            </div>
          )}
          <div>
            <label className={E.rotulo} htmlFor="celular">WhatsApp {dados.modo === "Entrega" ? "" : "(opcional)"}</label>
            <input id="celular" className={E.campo} value={dados.celular} maxLength={20} inputMode="tel" autoComplete="tel" onChange={(e) => mudar("celular", e.target.value)} />
          </div>
          <div>
            <label className={E.rotulo} htmlFor="obs">Observação (opcional)</label>
            <input id="obs" className={E.campo} value={dados.observacao} maxLength={200} placeholder="Ex.: sem cebola" onChange={(e) => mudar("observacao", e.target.value)} />
          </div>
          {cardapio.temPix && (
            <div>
              <span className={E.rotulo}>Como vai pagar?</span>
              <div className="flex flex-wrap gap-2">
                <button type="button" className={dados.pagarPorPix ? E.chipAtivo : E.chip} onClick={() => mudar("pagarPorPix", true)}>
                  Pix agora
                </button>
                <button type="button" className={!dados.pagarPorPix ? E.chipAtivo : E.chip} onClick={() => mudar("pagarPorPix", false)}>
                  Na hora (cartão ou dinheiro)
                </button>
              </div>
            </div>
          )}
          {!cardapio.temPix && <p className={`text-sm ${E.suave}`}>O pagamento é feito direto com a loja.</p>}
        </section>
      )}

      {erro && <p className={`mt-4 ${E.erro}`}>{erro}</p>}

      {total.unidades > 0 && (
        <div className="fixed inset-x-0 bottom-0 border-t border-[#EADFD6] bg-[#FAF7F4]/95 px-5 pb-[max(1rem,env(safe-area-inset-bottom))] pt-3 backdrop-blur">
          <div className="mx-auto max-w-lg">
            <p className={`mb-2 text-center text-sm ${E.suave}`}>
              {total.unidades} {total.unidades === 1 ? "item" : "itens"} · <strong className={E.texto}>{brl(total.valor)}</strong>
            </p>
            {abrirForm ? (
              <button type="button" className={E.botaoEscuro} disabled={enviando} onClick={enviar}>
                {enviando ? "Mandando…" : "Mandar pedido"}
              </button>
            ) : (
              <button type="button" className={E.botaoEscuro} onClick={() => setAbrirForm(true)}>
                Continuar
              </button>
            )}
          </div>
        </div>
      )}
    </main>
  );
}
