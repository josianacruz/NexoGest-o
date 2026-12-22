"use client";

import { useEffect, useState } from "react";
import { textoDoErro } from "../../lib/api";
import { type TipoDeNegocio } from "../../lib/tiposDeNegocio";
import { CartoesDeRamo } from "./CartoesDeRamo";
import { useEmpresa } from "./EmpresaContext";
import { SUAVE } from "./tokens";

export const chaveTipoDispensado = (empresaId: number) => `nexo_tipo_dispensado_${empresaId}`;

// Primeiro acesso: pergunta o tipo do negócio para o menu mostrar só o que a pessoa usa. Só aparece para a Dono de uma
// empresa nova que ainda não escolheu (o servidor decide). "Agora não" esconde por este aparelho; os dados nunca somem.
export default function EscolherTipoDeNegocio() {
  const { empresa, api } = useEmpresa();
  const [dispensado, setDispensado] = useState(true);
  const [escolhido, setEscolhido] = useState<TipoDeNegocio | null>(null);
  const [salvando, setSalvando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);

  useEffect(() => {
    if (!empresa) return;
    try {
      setDispensado(localStorage.getItem(chaveTipoDispensado(empresa.id)) === "1");
    } catch {
      setDispensado(false);
    }
  }, [empresa?.id]);

  if (!empresa?.precisaEscolherTipo || dispensado) return null;

  function agoraNao() {
    try {
      localStorage.setItem(chaveTipoDispensado(empresa!.id), "1");
    } catch {
      /* sem armazenamento: some só até recarregar */
    }
    setDispensado(true);
  }

  async function confirmar() {
    if (!escolhido || salvando) return;
    setSalvando(true);
    setErro(null);
    try {
      const r = await api("/tipo-de-negocio", { method: "PUT", body: JSON.stringify({ perfil: escolhido.perfil }) });
      if (!r.ok) {
        const d = await r.json().catch(() => null);
        setErro(d?.mensagem ?? "Não consegui salvar agora. Tente de novo.");
        return;
      }
      window.location.reload(); // o menu passa a mostrar só os módulos do tipo escolhido
    } catch (e) {
      setErro(textoDoErro(e, "Não consegui salvar agora. Tente de novo."));
    } finally {
      setSalvando(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 grid place-items-end bg-slate-900/50 sm:place-items-center sm:p-4" role="dialog" aria-modal="true" aria-labelledby="titulo-tipo">
      <div className={`${SUAVE.cartao} flex max-h-[94vh] w-full max-w-lg flex-col overflow-hidden rounded-b-none sm:rounded-b-2xl`}>
        <div className="px-5 pt-5">
          <h2 id="titulo-tipo" className="text-xl font-bold">
            O que você faz no seu negócio?
          </h2>
          <p className={`mt-1 text-sm ${SUAVE.textoSuave}`}>Assim o menu mostra só o que você usa. Nenhum dado é apagado, e você pode trocar depois em Configurações.</p>
        </div>

        <div className="overflow-y-auto px-5 py-4">
          <CartoesDeRamo escolhido={escolhido?.perfil} aoEscolher={setEscolhido} />
        </div>

        {erro && (
          <p role="alert" className={`mx-5 mb-3 rounded-2xl p-3 text-sm ${SUAVE.seloErro}`}>
            {erro}
          </p>
        )}

        <div className="flex gap-2 px-5 pb-5">
          <button type="button" onClick={agoraNao} disabled={salvando} className={`${SUAVE.botaoSecundario} flex-1`}>
            Agora não
          </button>
          <button type="button" onClick={confirmar} disabled={!escolhido || salvando} className={`${SUAVE.botaoPrimario} flex-1`}>
            {salvando ? "Salvando…" : "Confirmar"}
          </button>
        </div>
      </div>
    </div>
  );
}
