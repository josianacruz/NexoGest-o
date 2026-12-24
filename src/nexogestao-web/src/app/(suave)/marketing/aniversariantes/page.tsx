"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useEmpresa } from "../../../_suave/EmpresaContext";
import ListaDeChamada, { type PessoaParaChamar } from "../../../_suave/ListaDeChamada";
import { SUAVE } from "../../../_suave/tokens";
import { separarNomeEslogan } from "../../../../lib/modulos";
import { DESCONTOS_ANIVERSARIO, MESES, mensagemAniversario } from "../../../../lib/mensagensSalao";

interface Aniversariante {
  id: number;
  nome: string;
  telefone: string | null;
  dia: number;
}

// Aniversariantes do mês: lista pronta, um toque no presente (ou sem desconto) e um toque em Enviar.
export default function AniversariantesPage() {
  const { empresa, api } = useEmpresa();
  const mesAtual = new Date().getMonth() + 1;
  const [mes, setMes] = useState(mesAtual);
  const [desconto, setDesconto] = useState<number>(10);
  const [lista, setLista] = useState<PessoaParaChamar[] | null>(null);
  const [erro, setErro] = useState(false);
  const hoje = new Date().getDate();

  useEffect(() => {
    if (!empresa) return;
    let vivo = true;
    setLista(null);
    setErro(false);
    api(`/clientes/aniversariantes?mes=${mes}`)
      .then((r) => (r.ok ? r.json() : Promise.reject()))
      .then((d: Aniversariante[]) =>
        vivo && setLista(d.map((c) => ({ id: c.id, nome: c.nome, telefone: c.telefone, detalhe: mes === mesAtual && c.dia === hoje ? "🎂 É hoje!" : `Dia ${c.dia}` }))),
      )
      .catch(() => vivo && setErro(true));
    return () => {
      vivo = false;
    };
  }, [empresa?.id, mes]);

  if (!empresa) return null;
  const loja = separarNomeEslogan(empresa.nome).nome;
  const link = empresa.modulos.includes("Agenda") && typeof window !== "undefined" ? `${window.location.origin}/agendar/${empresa.id}` : null;
  const proximo = (mesAtual % 12) + 1;

  return (
    <main className="mx-auto w-full max-w-2xl space-y-4 px-4 py-6 sm:px-6">
      <Link href="/marketing" className={`text-sm ${SUAVE.textoSuave}`}>
        ← Divulgação
      </Link>
      <header>
        <h1 className="font-serif text-2xl font-semibold tracking-wide">Aniversariantes</h1>
        <div className="mt-2 h-px w-10 bg-[#C9A96E]" />
        <p className={`mt-2 text-sm ${SUAVE.textoSuave}`}>Mande os parabéns com um mimo. O aniversário fica no cadastro da cliente (dia/mês).</p>
      </header>

      <div className="flex gap-2" role="group" aria-label="Mês">
        {[mesAtual, proximo].map((m) => (
          <button key={m} type="button" aria-pressed={mes === m} onClick={() => setMes(m)} className={mes === m ? SUAVE.chipAtivo : SUAVE.chip}>
            {MESES[m - 1][0].toUpperCase() + MESES[m - 1].slice(1)}
          </button>
        ))}
      </div>

      <fieldset>
        <legend className={SUAVE.rotulo}>Presente</legend>
        <div className="flex flex-wrap gap-2">
          {DESCONTOS_ANIVERSARIO.map((d) => (
            <button key={d} type="button" aria-pressed={desconto === d} onClick={() => setDesconto(d)} className={desconto === d ? SUAVE.chipAtivo : SUAVE.chip}>
              {d === 0 ? "Só os parabéns" : `${d}% off`}
            </button>
          ))}
        </div>
      </fieldset>

      {erro ? (
        <p className={`rounded-2xl p-3 text-sm ${SUAVE.seloErro}`}>Não consegui carregar a lista. Tente de novo daqui a pouco.</p>
      ) : lista === null ? (
        <p className={`text-sm ${SUAVE.textoSuave}`}>Carregando…</p>
      ) : (
        <ListaDeChamada
          grupo={`aniv${mes}`}
          empresaId={empresa.id}
          pessoas={lista}
          mensagem={(p) => mensagemAniversario(p.nome, loja, desconto, link)}
          vazio={`Nenhuma aniversariante em ${MESES[mes - 1]}. Coloque o aniversário no cadastro das clientes para elas aparecerem aqui.`}
        />
      )}
    </main>
  );
}
