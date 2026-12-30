"use client";

import { useState } from "react";
import { API_URL, apiFetch, textoDoErro } from "../../lib/api";
import { esquecerMinhasEmpresas } from "../../lib/minhasEmpresas";
import { tipoDaEmpresa, type TipoDeNegocio } from "../../lib/tiposDeNegocio";
import { CartoesDeRamo } from "./CartoesDeRamo";
import { SUAVE } from "./tokens";

// Configurações > Ramo do negócio: quem escolheu errado no cadastro (ex.: vende produtos e marcou salão) troca aqui.
// Só muda quais telas aparecem no menu; nada do que já foi cadastrado é apagado.
export default function RamoDoNegocio({ empresaId, tipoNegocio, modulos = [], ehDono }: { empresaId: number; tipoNegocio: string | number | null | undefined; modulos?: readonly string[]; ehDono: boolean }) {
  const atual = tipoDaEmpresa(tipoNegocio, modulos);
  const [novo, setNovo] = useState<TipoDeNegocio | null>(null);
  const [salvando, setSalvando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);

  async function confirmar() {
    if (!novo || salvando) return;
    setSalvando(true);
    setErro(null);
    try {
      const res = await apiFetch(`${API_URL}/api/empresas/${empresaId}/tipo-de-negocio`, {
        method: "PUT",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${localStorage.getItem("nexo_token") ?? ""}` },
        body: JSON.stringify({ perfil: novo.perfil }),
      });
      if (!res.ok) {
        const corpo = await res.json().catch(() => null);
        setErro(res.status === 403 ? "Só o Dono da loja pode trocar o ramo." : (corpo?.mensagem ?? "Não foi possível trocar o ramo. Tente de novo."));
        return;
      }
      esquecerMinhasEmpresas();
      window.location.reload(); // o menu passa a mostrar as telas do ramo novo
    } catch (e) {
      setErro(textoDoErro(e, "Não foi possível trocar o ramo. Tente de novo."));
    } finally {
      setSalvando(false);
    }
  }

  return (
    <section className={`${SUAVE.cartao} p-5`}>
      <h2 className="mb-1 font-semibold">Ramo do negócio</h2>
      <p className={`mb-4 text-sm ${SUAVE.textoSuave}`}>
        {atual ? `Hoje: ${atual.acao}. ` : ""}Se escolheu errado no cadastro, troque aqui. O menu muda para as telas do ramo novo e nada do que você já cadastrou é apagado.
      </p>
      <CartoesDeRamo escolhido={novo?.perfil ?? atual?.perfil} aoEscolher={(t) => setNovo(t.perfil === atual?.perfil ? null : t)} desligado={!ehDono || salvando} />
      {novo && (
        <div className={`mt-3 grid gap-2 rounded-2xl p-3 text-sm ${SUAVE.seloAviso}`}>
          <p>
            Trocar para “{novo.acao}”? O menu vai mostrar: {novo.mostra}.
          </p>
          <div className="flex flex-wrap gap-2">
            <button type="button" onClick={confirmar} disabled={salvando} className={SUAVE.botaoPrimario}>
              {salvando ? "Trocando…" : "Trocar o ramo"}
            </button>
            <button type="button" onClick={() => setNovo(null)} disabled={salvando} className={SUAVE.botaoSecundario}>
              Cancelar
            </button>
          </div>
        </div>
      )}
      {erro && (
        <p role="alert" className={`mt-3 rounded-2xl p-3 text-sm ${SUAVE.seloErro}`}>
          {erro}
        </p>
      )}
      {!ehDono && <p className={`mt-3 text-sm ${SUAVE.textoSuave}`}>Só o Dono da loja pode trocar o ramo.</p>}
    </section>
  );
}
