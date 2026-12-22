"use client";

import { useEffect, useState } from "react";
import { inputStyle, labelStyle, botaoPrimario, cardStyle } from "../../_components/ui";
import { NOMES_DAS_CHAVES, type PixDaLoja, type TipoChavePix } from "../../../lib/pix";
import { useEmpresa } from "../EmpresaContext";
import { esquecerPixDaLoja } from "./usePixDaLoja";

interface Campos {
  tipoChavePix: TipoChavePix;
  chavePix: string;
  nomeRecebedor: string;
  cidadeRecebedor: string;
}

const VAZIO: Campos = { tipoChavePix: "Celular", chavePix: "", nomeRecebedor: "", cidadeRecebedor: "" };
const paraCampos = (p: PixDaLoja): Campos => ({
  tipoChavePix: p.tipoChavePix ?? "Celular",
  chavePix: p.chavePix ?? "",
  nomeRecebedor: p.nomeRecebedor ?? "",
  cidadeRecebedor: p.cidadeRecebedor ?? "",
});

// "Pix da loja": a dona cadastra a chave uma vez e o QR Code com o valor certo aparece em todo lugar
// onde o cliente paga (caixa, comandas, contas do salão, agenda, cobranças e pedido pelo site).
export default function PixDaLojaForm() {
  const { empresa, api } = useEmpresa();
  const ehDono = !!empresa?.podeAdministrar;
  const [c, setC] = useState<Campos>(VAZIO);
  const [temPix, setTemPix] = useState(false);
  const [carregando, setCarregando] = useState(true);
  const [salvando, setSalvando] = useState(false);
  const [aviso, setAviso] = useState<{ tipo: "ok" | "erro"; texto: string } | null>(null);

  useEffect(() => {
    if (!empresa) return;
    api("/pix")
      .then((r) => (r.ok ? (r.json() as Promise<PixDaLoja>) : null))
      .then((p) => {
        if (!p) return;
        setTemPix(p.temPix);
        setC(p.temPix ? paraCampos(p) : VAZIO);
      })
      .catch(() => setAviso({ tipo: "erro", texto: "Não consegui ler o Pix da loja. Confira a internet e abra a tela de novo." }))
      .finally(() => setCarregando(false));
  }, [empresa?.id]);

  async function salvar(e: React.FormEvent) {
    e.preventDefault();
    if (!empresa || salvando) return;
    setSalvando(true);
    setAviso(null);
    try {
      const r = await api("/pix", { method: "PUT", body: JSON.stringify({ ...c, chavePix: c.chavePix.trim() || null }) });
      const d = await r.json().catch(() => null);
      if (!r.ok) return setAviso({ tipo: "erro", texto: d?.mensagem ?? "Não foi possível salvar o Pix." });
      setTemPix(d.temPix);
      setC(d.temPix ? paraCampos(d) : VAZIO);
      esquecerPixDaLoja(empresa.id);
      setAviso({ tipo: "ok", texto: d.temPix ? "Pix salvo. O QR Code já aparece nas telas de pagamento." : "Pix tirado. O QR Code não aparece mais." });
    } catch {
      setAviso({ tipo: "erro", texto: "Sem conexão. O que você digitou continua aqui; tente de novo." });
    } finally {
      setSalvando(false);
    }
  }

  const escrever = (campo: keyof Campos) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => setC((a) => ({ ...a, [campo]: e.target.value }));

  return (
    <section id="pix" className={`${cardStyle} p-5 scroll-mt-20`}>
      <h2 className="font-semibold mb-1">Pix da loja</h2>
      <p className="text-sm text-black/60 dark:text-white/60 mb-4">
        Cadastre uma vez e o QR Code do Pix com o valor certo aparece nas vendas, comandas, contas, agenda, cobranças e no pedido pelo site. O dinheiro cai direto na sua conta, sem taxa. O sistema não fica sabendo sozinho que caiu: confira no app do banco.
      </p>
      {carregando ? (
        <p className="text-sm">Carregando…</p>
      ) : (
        <form onSubmit={salvar} className="grid max-w-md gap-3">
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="flex flex-col gap-1">
              <label htmlFor="pix-tipo" className={labelStyle}>
                Tipo da chave
              </label>
              <select id="pix-tipo" value={c.tipoChavePix} onChange={escrever("tipoChavePix")} disabled={!ehDono} className={inputStyle}>
                {(Object.keys(NOMES_DAS_CHAVES) as TipoChavePix[]).map((t) => (
                  <option key={t} value={t}>
                    {NOMES_DAS_CHAVES[t]}
                  </option>
                ))}
              </select>
            </div>
            <div className="flex flex-col gap-1">
              <label htmlFor="pix-chave" className={labelStyle}>
                Chave Pix
              </label>
              <input id="pix-chave" value={c.chavePix} onChange={escrever("chavePix")} maxLength={80} disabled={!ehDono} autoComplete="off" className={inputStyle} />
            </div>
            <div className="flex flex-col gap-1">
              <label htmlFor="pix-nome" className={labelStyle}>
                Nome de quem recebe
              </label>
              <input id="pix-nome" value={c.nomeRecebedor} onChange={escrever("nomeRecebedor")} maxLength={25} disabled={!ehDono} placeholder="Como aparece no banco" className={inputStyle} />
            </div>
            <div className="flex flex-col gap-1">
              <label htmlFor="pix-cidade" className={labelStyle}>
                Cidade
              </label>
              <input id="pix-cidade" value={c.cidadeRecebedor} onChange={escrever("cidadeRecebedor")} maxLength={15} disabled={!ehDono} className={inputStyle} />
            </div>
          </div>
          <p className="text-xs text-black/60 dark:text-white/60">{temPix ? "Para parar de usar o Pix pelo sistema, apague a chave e salve." : "Sem chave, as telas de pagamento ficam como estão, sem QR Code."}</p>
          {aviso && (
            <p role={aviso.tipo === "erro" ? "alert" : "status"} className={`text-sm ${aviso.tipo === "erro" ? "text-red-600" : "text-emerald-700 dark:text-emerald-400"}`}>
              {aviso.texto}
            </p>
          )}
          {!ehDono && <p className="text-sm text-black/60 dark:text-white/60">Só o Dono da loja pode mudar a chave Pix.</p>}
          {ehDono && (
            <button type="submit" disabled={salvando} className={botaoPrimario}>
              {salvando ? "Salvando..." : "Salvar Pix"}
            </button>
          )}
        </form>
      )}
    </section>
  );
}
