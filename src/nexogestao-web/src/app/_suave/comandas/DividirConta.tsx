"use client";

import { useEffect, useMemo, useState } from "react";
import { copiarTexto } from "../../../lib/copiar";
import {
  dividirIgual,
  dividirPorItem,
  quantidadePuxada,
  textoDoResumo,
  type ItemParaDividir,
  type PessoaDaDivisao,
} from "../../../lib/dividirConta";
import PixNaHora from "../pix/PixNaHora";
import { SUAVE } from "../tokens";

// "Dividir a conta" no fechar comanda: a mesa quer saber quanto cada um paga.
// Partes iguais (o total por 4) ou por item (cada um puxa o que pediu, até 5 das 10 cervejas).
// É só a conta para mostrar na mesa: não muda a comanda nem como ela é fechada.
// Fica guardada neste aparelho, para não sumir se a tela da comanda for fechada no meio.

type Modo = "iguais" | "item";
interface Guardado {
  modo: Modo;
  quantasPessoas: number;
  pessoas: PessoaDaDivisao[];
}

const MAX_PESSOAS = 30;
const brl = (v: number) => `R$ ${v.toFixed(2).replace(".", ",")}`;
const chave = (empresaId: number, comandaId: number) => `nexo-dividir-${empresaId}-${comandaId}`;

function ler(empresaId: number, comandaId: number): Guardado {
  const vazio: Guardado = { modo: "iguais", quantasPessoas: 2, pessoas: [] };
  try {
    const texto = localStorage.getItem(chave(empresaId, comandaId));
    if (!texto) return vazio;
    const g = JSON.parse(texto) as Partial<Guardado>;
    return {
      modo: g.modo === "item" ? "item" : "iguais",
      quantasPessoas: Math.min(MAX_PESSOAS, Math.max(1, Math.floor(Number(g.quantasPessoas) || 2))),
      pessoas: Array.isArray(g.pessoas)
        ? g.pessoas
            .filter((p) => p && typeof p.nome === "string" && p.itens && typeof p.itens === "object")
            .slice(0, MAX_PESSOAS)
            .map((p) => ({ nome: p.nome.slice(0, 30), itens: p.itens }))
        : [],
    };
  } catch {
    return vazio;
  }
}

/** Apaga a divisão guardada quando a comanda é fechada ou cancelada. */
export function esquecerDivisao(empresaId: number, comandaId: number) {
  try {
    localStorage.removeItem(chave(empresaId, comandaId));
  } catch {
    /* sem espaço guardado: nada a apagar */
  }
}

export default function DividirConta({
  empresaId,
  comandaId,
  titulo,
  itens,
  desconto,
  total,
}: {
  empresaId: number;
  comandaId: number;
  titulo: string;
  itens: ItemParaDividir[];
  desconto: number;
  total: number;
}) {
  const [aberto, setAberto] = useState(false);
  const [estado, setEstado] = useState<Guardado>(() => ler(empresaId, comandaId));
  const [nomeNovo, setNomeNovo] = useState("");
  const [selecionada, setSelecionada] = useState(0);
  const [copiado, setCopiado] = useState(false);

  useEffect(() => {
    try {
      localStorage.setItem(chave(empresaId, comandaId), JSON.stringify(estado));
    } catch {
      /* aparelho sem espaço: a divisão só não fica guardada */
    }
  }, [empresaId, comandaId, estado]);

  const partesIguais = useMemo(() => dividirIgual(total, estado.quantasPessoas), [total, estado.quantasPessoas]);
  const porItem = useMemo(() => dividirPorItem(itens, estado.pessoas, desconto), [itens, estado.pessoas, desconto]);
  const pessoaAtual = estado.pessoas[selecionada] ? selecionada : estado.pessoas.length - 1;

  function mudarPessoas(n: number) {
    setEstado((e) => ({ ...e, quantasPessoas: Math.min(MAX_PESSOAS, Math.max(1, n)) }));
  }

  function adicionarPessoa() {
    const nome = nomeNovo.trim().replace(/\s+/g, " ").slice(0, 30) || `Pessoa ${estado.pessoas.length + 1}`;
    if (estado.pessoas.length >= MAX_PESSOAS) return;
    setEstado((e) => ({ ...e, pessoas: [...e.pessoas, { nome, itens: {} }] }));
    setSelecionada(estado.pessoas.length);
    setNomeNovo("");
  }

  function removerPessoa(indice: number) {
    setEstado((e) => ({ ...e, pessoas: e.pessoas.filter((_, i) => i !== indice) }));
    setSelecionada(0);
  }

  function mudarItem(itemId: number, delta: number | "tudo") {
    if (pessoaAtual < 0) return;
    setEstado((e) => {
      const item = itens.find((i) => i.id === itemId);
      if (!item) return e;
      const pessoas = e.pessoas.map((p) => ({ ...p, itens: { ...p.itens } }));
      const pessoa = pessoas[pessoaAtual];
      const atual = pessoa.itens[itemId] ?? 0;
      const livre = item.quantidade - quantidadePuxada(pessoas, itemId);
      const nova = delta === "tudo" ? atual + livre : Math.max(0, Math.min(atual + delta, atual + livre));
      if (nova > 0) pessoa.itens[itemId] = nova;
      else delete pessoa.itens[itemId];
      return { ...e, pessoas };
    });
  }

  async function copiar() {
    const texto =
      estado.modo === "iguais"
        ? textoDoResumo(
            titulo,
            partesIguais.map((v, i) => ({ nome: `Pessoa ${i + 1}`, valor: v })),
            total,
          )
        : textoDoResumo(titulo, porItem.pessoas, porItem.total, porItem.restante);
    const ok = await copiarTexto(texto);
    setCopiado(ok);
    if (ok) setTimeout(() => setCopiado(false), 2500);
  }

  if (itens.length === 0 || total <= 0) return null;

  if (!aberto)
    return (
      <button
        type="button"
        data-ajuda="comanda-dividir"
        onClick={() => setAberto(true)}
        className={`${SUAVE.botaoPequeno} ${SUAVE.botaoSecundario} self-start`}
      >
        ➗ Dividir a conta
      </button>
    );

  const iguaisSaoIguais = partesIguais.every((v) => v === partesIguais[0]);

  return (
    <div data-ajuda="comanda-dividir" className={`${SUAVE.cartao} p-3 flex flex-col gap-3`}>
      <div className="flex items-center justify-between gap-2">
        <p className="font-semibold text-sm">➗ Dividir a conta</p>
        <button type="button" onClick={() => setAberto(false)} className={`text-xs ${SUAVE.textoFraco} hover:underline`}>
          Esconder
        </button>
      </div>

      <div className="flex gap-2">
        <button
          type="button"
          onClick={() => setEstado((e) => ({ ...e, modo: "iguais" }))}
          className={estado.modo === "iguais" ? SUAVE.chipAtivo : SUAVE.chip}
        >
          Partes iguais
        </button>
        <button
          type="button"
          onClick={() => setEstado((e) => ({ ...e, modo: "item" }))}
          className={estado.modo === "item" ? SUAVE.chipAtivo : SUAVE.chip}
        >
          Cada um o seu
        </button>
      </div>

      {estado.modo === "iguais" ? (
        <div className="flex flex-col gap-2">
          <div className="flex items-center gap-3">
            <span className="text-sm">Quantas pessoas?</span>
            <button
              type="button"
              aria-label="Menos uma pessoa"
              onClick={() => mudarPessoas(estado.quantasPessoas - 1)}
              className="w-9 h-9 rounded-xl bg-black/5 dark:bg-white/10 text-lg"
            >
              −
            </button>
            <span className="w-6 text-center font-semibold">{estado.quantasPessoas}</span>
            <button
              type="button"
              aria-label="Mais uma pessoa"
              onClick={() => mudarPessoas(estado.quantasPessoas + 1)}
              className="w-9 h-9 rounded-xl bg-black/5 dark:bg-white/10 text-lg"
            >
              +
            </button>
          </div>
          {iguaisSaoIguais ? (
            <p className="text-lg font-bold">Cada um paga {brl(partesIguais[0])}</p>
          ) : (
            <ul className="text-sm space-y-0.5">
              {partesIguais.map((v, i) => (
                <li key={i} className="flex flex-col gap-1">
                  <span className="flex justify-between">
                    <span>Pessoa {i + 1}</span>
                    <span className="font-semibold">{brl(v)}</span>
                  </span>
                  <PixNaHora valor={v} referencia={`${titulo}P${i + 1}`} />
                </li>
              ))}
            </ul>
          )}
          {iguaisSaoIguais && <PixNaHora valor={partesIguais[0]} referencia={`${titulo}P`} />}
        </div>
      ) : (
        <div className="flex flex-col gap-3">
          <div className="flex gap-2">
            <input
              value={nomeNovo}
              onChange={(e) => setNomeNovo(e.target.value)}
              onKeyDown={(e) => e.key === "Enter" && adicionarPessoa()}
              placeholder="Nome de quem vai pagar"
              maxLength={30}
              className={`${SUAVE.campo} flex-1 min-w-0`}
            />
            <button type="button" onClick={adicionarPessoa} className={`${SUAVE.botaoPequeno} ${SUAVE.botaoSecundario}`}>
              + Pessoa
            </button>
          </div>

          {estado.pessoas.length === 0 ? (
            <p className={`text-sm ${SUAVE.textoFraco}`}>Escreva o nome de quem vai pagar e toque em + Pessoa. Depois puxe os itens dela.</p>
          ) : (
            <>
              <div className="flex flex-wrap gap-2">
                {estado.pessoas.map((p, i) => (
                  <span key={i} className="inline-flex items-center">
                    <button type="button" onClick={() => setSelecionada(i)} className={i === pessoaAtual ? SUAVE.chipAtivo : SUAVE.chip}>
                      {p.nome}
                    </button>
                    <button
                      type="button"
                      aria-label={`Tirar ${p.nome}`}
                      onClick={() => removerPessoa(i)}
                      className={`ml-1 text-xs ${SUAVE.textoFraco} hover:text-rose-600`}
                    >
                      ✕
                    </button>
                  </span>
                ))}
              </div>

              <div className="flex flex-col gap-1">
                <p className={`text-xs ${SUAVE.textoSuave}`}>
                  Itens de <strong>{estado.pessoas[pessoaAtual]?.nome}</strong>:
                </p>
                {itens.map((item) => {
                  const daPessoa = estado.pessoas[pessoaAtual]?.itens[item.id] ?? 0;
                  const livre = item.quantidade - quantidadePuxada(estado.pessoas, item.id);
                  return (
                    <div key={item.id} className="flex items-center gap-2 text-sm py-1 border-b border-black/5 dark:border-white/5 last:border-0">
                      <div className="flex-1 min-w-0">
                        <p className="truncate">{item.nome}</p>
                        <p className={`text-xs ${SUAVE.textoFraco}`}>{livre > 0 ? `faltam ${livre} de ${item.quantidade}` : "todos já puxados"}</p>
                      </div>
                      <button
                        type="button"
                        aria-label={`Tirar um ${item.nome}`}
                        onClick={() => mudarItem(item.id, -1)}
                        disabled={daPessoa === 0}
                        className="w-8 h-8 rounded-lg bg-black/5 dark:bg-white/10 disabled:opacity-40"
                      >
                        −
                      </button>
                      <span className="w-5 text-center font-semibold">{daPessoa}</span>
                      <button
                        type="button"
                        aria-label={`Puxar um ${item.nome}`}
                        onClick={() => mudarItem(item.id, 1)}
                        disabled={livre === 0}
                        className="w-8 h-8 rounded-lg bg-black/5 dark:bg-white/10 disabled:opacity-40"
                      >
                        +
                      </button>
                      <button
                        type="button"
                        onClick={() => mudarItem(item.id, "tudo")}
                        disabled={livre === 0}
                        className="text-xs font-semibold text-violet-800 dark:text-violet-200 disabled:opacity-40"
                      >
                        Puxar o resto
                      </button>
                    </div>
                  );
                })}
              </div>

              <div className="rounded-xl bg-violet-50 dark:bg-violet-300/10 p-3 flex flex-col gap-2">
                <p className="text-xs font-semibold">Quanto cada um paga</p>
                {porItem.pessoas.map((p, i) => (
                  <div key={i} className="text-sm flex flex-col gap-1">
                    <div className="flex justify-between gap-2">
                      <span className="font-medium">{p.nome}</span>
                      <span className="font-bold">{brl(p.valor)}</span>
                    </div>
                    {p.itens.length > 0 && (
                      <p className={`text-xs ${SUAVE.textoFraco}`}>{p.itens.map((x) => `${x.quantidade}x ${x.nome}`).join(", ")}</p>
                    )}
                    {p.valor > 0 && <PixNaHora valor={p.valor} referencia={`${titulo}P${i + 1}`} />}
                  </div>
                ))}
                {porItem.restante > 0 && (
                  <div className="text-sm flex justify-between gap-2 text-amber-700 dark:text-amber-400">
                    <span>Falta dividir</span>
                    <span className="font-semibold">{brl(porItem.restante)}</span>
                  </div>
                )}
                <div className="text-sm flex justify-between gap-2 border-t border-black/10 dark:border-white/10 pt-2">
                  <span>Total da mesa</span>
                  <span className="font-bold">{brl(porItem.total)}</span>
                </div>
              </div>
            </>
          )}
        </div>
      )}

      <div className="flex flex-wrap gap-2 items-center">
        <button type="button" onClick={copiar} className={`${SUAVE.botaoPequeno} ${SUAVE.botaoSecundario}`}>
          {copiado ? "Copiado!" : "Copiar a conta para o WhatsApp"}
        </button>
        {estado.modo === "item" && estado.pessoas.length > 0 && (
          <button
            type="button"
            onClick={() => setEstado((e) => ({ ...e, pessoas: [] }))}
            className={`text-xs ${SUAVE.textoFraco} hover:underline`}
          >
            Começar de novo
          </button>
        )}
      </div>
      {desconto > 0 && <p className={`text-xs ${SUAVE.textoFraco}`}>O desconto da comanda já está repartido entre todos.</p>}
    </div>
  );
}
