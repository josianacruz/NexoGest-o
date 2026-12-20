"use client";

import { useEffect, useState } from "react";
import { brl } from "../../../../lib/chic";
import { E } from "../../_estilo";
import { buscarGeladeira, type ItemGeladeira } from "../../_avaliacao";

// "Na geladeira": bebidas e comidinhas que o salão vende. Só aparece se a dona ligou Produtos e cadastrou algo
// com estoque. É só vitrine: a cliente pede lá no salão e a dona lança a venda.
export default function NaGeladeira({ empresaId }: { empresaId: number }) {
  const [itens, setItens] = useState<ItemGeladeira[]>([]);

  useEffect(() => {
    let vivo = true;
    buscarGeladeira(empresaId).then((i) => vivo && setItens(i));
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

  return (
    <section aria-label="Na geladeira" className="mt-8">
      <h2 className={`${E.titulo} mb-1 text-xl font-semibold`}>Na geladeira</h2>
      <p className={`mb-3 text-sm ${E.suave}`}>Para curtir enquanto é atendida. É só pedir lá no salão.</p>
      {[...grupos.entries()].map(([grupo, lista]) => (
        <div key={grupo} className="mb-4">
          <p className="mb-2 text-xs font-bold uppercase tracking-[0.2em] text-[#8A6A2F]">{grupo}</p>
          <ul className={`${E.cartao} divide-y divide-[#EADFD6]`}>
            {lista.map((i) => (
              <li key={i.id} className="flex items-center gap-3 p-3">
                {i.fotoUrl ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={i.fotoUrl} alt="" className="h-12 w-12 shrink-0 rounded-xl object-cover" loading="lazy" />
                ) : (
                  <span className="grid h-12 w-12 shrink-0 place-items-center rounded-xl bg-[#F7DDE0] text-xl" aria-hidden="true">
                    🥤
                  </span>
                )}
                <span className="min-w-0 flex-1 truncate">{i.nome}</span>
                <span className={`shrink-0 font-semibold ${E.dourado}`}>{brl(i.preco)}</span>
              </li>
            ))}
          </ul>
        </div>
      ))}
    </section>
  );
}
