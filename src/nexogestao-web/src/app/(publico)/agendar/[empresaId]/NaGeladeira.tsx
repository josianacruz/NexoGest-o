"use client";

import { useEffect, useState } from "react";
import { brl } from "../../../../lib/chic";
import { corpoDoPedido, mudarQuantidade, totalDoPedido, type Quantidades } from "../../../../lib/pedidoCardapio";
import { E } from "../../_estilo";
import { buscarGeladeira, enviarPedidoDoCardapio, type ItemGeladeira } from "../../_avaliacao";
import { filtrarNomeDePessoa, mascaraTelefone } from "../../../../lib/campos";

const CHAVE_CLIENTE = "nexo_cliente_publico"; // mesmo lugar da página de agendar: nome e celular só neste aparelho

// Cardápio de comidas e bebidas do salão. A cliente escolhe com + e −, toca em Pedir e o pedido chega para a dona.
// O pedido entra na conta dela no salão (a do horário de hoje, pelo celular, ou uma conta com o nome). O pagamento é no salão.
export default function NaGeladeira({ empresaId }: { empresaId: number }) {
  const [itens, setItens] = useState<ItemGeladeira[]>([]);
  const [qtd, setQtd] = useState<Quantidades>({});
  const [abrirForm, setAbrirForm] = useState(false);
  const [nome, setNome] = useState("");
  const [celular, setCelular] = useState("");
  const [enviando, setEnviando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const [enviado, setEnviado] = useState<{ resumo: string; naConta: boolean } | null>(null);

  useEffect(() => {
    let vivo = true;
    buscarGeladeira(empresaId).then((i) => vivo && setItens(i));
    try {
      const salvo = JSON.parse(localStorage.getItem(CHAVE_CLIENTE) ?? "null");
      if (salvo?.nome) setNome(String(salvo.nome).slice(0, 80));
      if (salvo?.celular) setCelular(String(salvo.celular).slice(0, 20));
    } catch {
      /* sem nada guardado */
    }
    return () => {
      vivo = false;
    };
  }, [empresaId]);

  if (itens.length === 0) return null;

  const grupos = new Map<string, ItemGeladeira[]>();
  for (const i of itens) {
    const g = i.categoria?.trim() || "Outros";
    grupos.set(g, [...(grupos.get(g) ?? []), i]);
  }
  const total = totalDoPedido(qtd, itens);

  async function pedir() {
    if (!nome.trim()) return setErro("Diga o seu nome para a gente saber de quem é o pedido.");
    setEnviando(true);
    setErro(null);
    const r = await enviarPedidoDoCardapio(empresaId, corpoDoPedido(qtd, itens, nome, celular));
    setEnviando(false);
    if (!r.ok) return setErro(r.mensagem);
    try {
      localStorage.setItem(CHAVE_CLIENTE, JSON.stringify({ nome: nome.trim(), celular: celular.trim() }));
    } catch {
      /* aparelho sem espaço: segue sem guardar */
    }
    setEnviado({ resumo: r.dados.resumo, naConta: r.dados.naConta });
    setQtd({});
    setAbrirForm(false);
  }

  return (
    <section aria-label="Cardápio" className="mt-8">
      <h2 className={`${E.titulo} mb-1 text-xl font-semibold`}>Cardápio</h2>
      <p className={`mb-3 text-sm ${E.suave}`}>Para curtir enquanto é atendida. Peça por aqui e pague no salão.</p>

      {enviado && (
        <p className={`${E.ok} mb-3`} role="status">
          Pedido enviado: {enviado.resumo}. Já está na sua conta, é só pagar no salão.
        </p>
      )}

      {[...grupos.entries()].map(([grupo, lista]) => (
        <div key={grupo} className="mb-4">
          <p className="mb-2 text-xs font-bold uppercase tracking-[0.2em] text-[#8A6A2F]">{grupo}</p>
          <ul className={`${E.cartao} divide-y divide-[#EADFD6]`}>
            {lista.map((i) => {
              const q = qtd[i.id] ?? 0;
              return (
                <li key={i.id} className="flex items-center gap-3 p-3">
                  {i.fotoUrl ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={i.fotoUrl} alt="" className="h-12 w-12 shrink-0 rounded-xl object-cover" loading="lazy" />
                  ) : (
                    <span className="grid h-12 w-12 shrink-0 place-items-center rounded-xl bg-[#F7DDE0] text-xl" aria-hidden="true">
                      🥤
                    </span>
                  )}
                  <span className="min-w-0 flex-1">
                    <span className="block truncate">{i.nome}</span>
                    <span className={`text-sm font-semibold ${E.dourado}`}>{brl(i.preco)}</span>
                  </span>
                  {q > 0 && (
                    <button type="button" aria-label={`Tirar um ${i.nome}`} onClick={() => setQtd((a) => mudarQuantidade(a, i.id, -1))} className="grid h-11 w-11 shrink-0 place-items-center rounded-full border border-[#DCCDBF] text-xl">
                      −
                    </button>
                  )}
                  {q > 0 && <span className="w-5 text-center font-semibold" aria-live="polite">{q}</span>}
                  <button
                    type="button"
                    aria-label={`Pedir ${i.nome}`}
                    onClick={() => {
                      setEnviado(null);
                      setQtd((a) => mudarQuantidade(a, i.id, 1));
                    }}
                    className="grid h-11 min-w-11 shrink-0 place-items-center rounded-full bg-[#E8B4BA] px-3 text-base font-semibold text-[#2F3036]"
                  >
                    {q > 0 ? "+" : "Pedir"}
                  </button>
                </li>
              );
            })}
          </ul>
        </div>
      ))}

      {total.unidades > 0 && (
        <div className={`${E.cartao} sticky bottom-3 z-10 grid gap-3 p-4`}>
          {abrirForm && (
            <>
              <div>
                <label htmlFor="pedido-nome" className={E.rotulo}>
                  Seu nome
                </label>
                <input id="pedido-nome" className={E.campo} value={nome} onChange={(e) => setNome(filtrarNomeDePessoa(e.target.value))} maxLength={80} autoComplete="name" />
              </div>
              <div>
                <label htmlFor="pedido-celular" className={E.rotulo}>
                  Seu WhatsApp (opcional)
                </label>
                <input id="pedido-celular" className={E.campo} type="tel" inputMode="tel" autoComplete="tel" placeholder="(11) 91234-5678" value={celular} onChange={(e) => setCelular(mascaraTelefone(e.target.value))} maxLength={20} />
                <p className={`mt-1 text-xs ${E.suave}`}>Se você tem horário hoje, o pedido entra na mesma conta do seu atendimento.</p>
              </div>
            </>
          )}
          {erro && (
            <p className={E.erro} role="alert">
              {erro}
            </p>
          )}
          <button type="button" className={E.botao} disabled={enviando} onClick={() => (abrirForm ? pedir() : setAbrirForm(true))}>
            {enviando ? "Enviando…" : `${abrirForm ? "Enviar pedido" : "Pedir"} · ${total.unidades} ${total.unidades === 1 ? "item" : "itens"} · ${brl(total.valor)}`}
          </button>
        </div>
      )}
    </section>
  );
}
