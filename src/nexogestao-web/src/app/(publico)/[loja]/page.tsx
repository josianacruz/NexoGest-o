"use client";

import { useEffect, useState } from "react";
import { useParams } from "next/navigation";
import CardapioParaPedir from "../_Pedir";
import { lojaPeloLink } from "../_pedidoOnline";
import { E } from "../_estilo";

// Link com o nome da loja (site/deposito-mg), o "app" de pedidos de cada loja. Abre o mesmo cardápio de /pedir/7.
// As telas do sistema (/login, /comandas...) têm nome fixo e vêm antes desta; a API não deixa uma loja usar esses nomes.
export default function LojaPeloNome() {
  const params = useParams();
  const link = String(params.loja ?? "").toLowerCase();
  const [empresaId, setEmpresaId] = useState<number | null>(null);
  const [erro, setErro] = useState<string | null>(null);

  useEffect(() => {
    let vivo = true;
    lojaPeloLink(link).then((r) => {
      if (!vivo) return;
      if (r.ok) setEmpresaId(r.dados.empresaId);
      else setErro(r.mensagem);
    });
    return () => {
      vivo = false;
    };
  }, [link]);

  if (empresaId) return <CardapioParaPedir empresaId={empresaId} />;
  return (
    <main className="mx-auto max-w-lg px-5 py-12">
      {erro ? (
        <div className={`${E.cartao} p-6 text-center`}>
          <p className={`${E.titulo} text-2xl ${E.texto}`}>Loja não encontrada</p>
          <p className={`mt-2 ${E.suave}`}>{erro}</p>
        </div>
      ) : (
        <p className={`text-center ${E.suave}`}>Abrindo o cardápio…</p>
      )}
    </main>
  );
}
