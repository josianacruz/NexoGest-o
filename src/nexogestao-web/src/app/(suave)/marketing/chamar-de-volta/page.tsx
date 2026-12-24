"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useEmpresa } from "../../../_suave/EmpresaContext";
import ListaDeChamada, { type PessoaParaChamar } from "../../../_suave/ListaDeChamada";
import { SUAVE } from "../../../_suave/tokens";
import { separarNomeEslogan } from "../../../../lib/modulos";
import { PERIODOS_SEM_VIR, mensagemChamarDeVolta } from "../../../../lib/mensagensSalao";

interface Sumida {
  id: number;
  nome: string;
  telefone: string;
  diasSemVir: number;
}

// Clientes que não voltam há 30, 60 ou 90 dias: um toque no período, um toque em Enviar.
export default function ChamarDeVoltaPage() {
  const { empresa, api } = useEmpresa();
  const [dias, setDias] = useState<number>(60);
  const [lista, setLista] = useState<PessoaParaChamar[] | null>(null);
  const [erro, setErro] = useState(false);

  useEffect(() => {
    if (!empresa) return;
    let vivo = true;
    setLista(null);
    setErro(false);
    api(`/clientes/sumidos?dias=${dias}`)
      .then((r) => (r.ok ? r.json() : Promise.reject()))
      .then((d: Sumida[]) => vivo && setLista(d.map((c) => ({ id: c.id, nome: c.nome, telefone: c.telefone, detalhe: `Última vez há ${c.diasSemVir} dias` }))))
      .catch(() => vivo && setErro(true));
    return () => {
      vivo = false;
    };
  }, [empresa?.id, dias]);

  if (!empresa) return null;
  const loja = separarNomeEslogan(empresa.nome).nome;
  const link = empresa.modulos.includes("Agenda") && typeof window !== "undefined" ? `${window.location.origin}/agendar/${empresa.id}` : null;

  return (
    <main className="mx-auto w-full max-w-2xl space-y-4 px-4 py-6 sm:px-6">
      <Link href="/marketing" className={`text-sm ${SUAVE.textoSuave}`}>
        ← Divulgação
      </Link>
      <header>
        <h1 className="font-serif text-2xl font-semibold tracking-wide">Chamar de volta</h1>
        <div className="mt-2 h-px w-10 bg-[#C9A96E]" />
        <p className={`mt-2 text-sm ${SUAVE.textoSuave}`}>Clientes que não voltam há um tempo. Toque em Enviar e o WhatsApp abre com a mensagem pronta.</p>
      </header>

      <div className="flex gap-2" role="group" aria-label="Há quanto tempo não vem">
        {PERIODOS_SEM_VIR.map((d) => (
          <button key={d} type="button" aria-pressed={dias === d} onClick={() => setDias(d)} className={dias === d ? SUAVE.chipAtivo : SUAVE.chip}>
            + de {d} dias
          </button>
        ))}
      </div>

      {erro ? (
        <p className={`rounded-2xl p-3 text-sm ${SUAVE.seloErro}`}>Não consegui carregar a lista. Tente de novo daqui a pouco.</p>
      ) : lista === null ? (
        <p className={`text-sm ${SUAVE.textoSuave}`}>Carregando…</p>
      ) : (
        <ListaDeChamada grupo="volta" empresaId={empresa.id} pessoas={lista} mensagem={(p) => mensagemChamarDeVolta(p.nome, loja, link)} vazio={`Ninguém sumido há mais de ${dias} dias. Sua agenda está em dia ✨`} />
      )}
    </main>
  );
}
