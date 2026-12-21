"use client";

import { useState } from "react";
import Folha from "../Folha";
import { SUAVE } from "../tokens";
import { useEmpresa } from "../EmpresaContext";
import CampoDinheiro from "./CampoDinheiro";
import { avisarMudancaNoCaixa } from "./useCaixa";

// Abrir o caixa: quanto de dinheiro já tem na gaveta para troco e, se quiser, um recado.
export default function AbrirCaixaFolha({ aoFechar, aoAbrir }: { aoFechar: () => void; aoAbrir?: () => void }) {
  const { api } = useEmpresa();
  const [valor, setValor] = useState(0);
  const [observacao, setObservacao] = useState("");
  const [ocupado, setOcupado] = useState(false);
  const [erro, setErro] = useState<string | null>(null);

  async function abrir(e: React.FormEvent) {
    e.preventDefault();
    setOcupado(true);
    setErro(null);
    try {
      const r = await api("/caixa/abrir", { method: "POST", body: JSON.stringify({ valorAbertura: valor, observacao }) });
      if (!r.ok && r.status !== 409) {
        const corpo = await r.json().catch(() => null);
        setErro(corpo?.mensagem ?? "Não consegui abrir o caixa. Tente de novo.");
        return;
      }
      // 409 = alguém já abriu (outro aparelho): segue do mesmo jeito, o caixa está aberto.
      avisarMudancaNoCaixa();
      aoAbrir?.();
      aoFechar();
    } catch {
      setErro("Não consegui abrir o caixa. Confira a internet e tente de novo.");
    } finally {
      setOcupado(false);
    }
  }

  return (
    <Folha titulo="Abrir caixa" subtitulo="Quanto de dinheiro tem na gaveta para troco" aoFechar={aoFechar}>
      <form onSubmit={abrir} className="grid gap-4">
        <CampoDinheiro id="valor-abertura" rotulo="Dinheiro para troco" valor={valor} aoMudar={setValor} autoFocus ajuda="caixa-troco" />
        <div>
          <label htmlFor="obs-abertura" className={SUAVE.rotulo}>
            Recado (opcional)
          </label>
          <textarea id="obs-abertura" rows={2} maxLength={500} className={SUAVE.campo} placeholder="Ex.: troco separado em moedas" value={observacao} onChange={(e) => setObservacao(e.target.value)} />
        </div>
        {erro && (
          <p className={`${SUAVE.selo} ${SUAVE.seloErro}`} role="alert">
            {erro}
          </p>
        )}
        <div className="grid grid-cols-[1fr_auto] gap-2">
          <button type="submit" disabled={ocupado} className={SUAVE.botaoPrimario}>
            {ocupado ? "Abrindo…" : "Abrir caixa"}
          </button>
          <button type="button" onClick={aoFechar} className={SUAVE.botaoSecundario}>
            Cancelar
          </button>
        </div>
      </form>
    </Folha>
  );
}
