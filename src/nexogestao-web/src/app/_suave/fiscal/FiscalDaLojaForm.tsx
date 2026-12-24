"use client";

import { useEffect, useState } from "react";
import { inputStyle, labelStyle, botaoPrimario, cardStyle } from "../../_components/ui";
import { useEmpresa } from "../EmpresaContext";
import { textoSemResposta } from "../../../lib/api";

interface Fiscal {
  habilitado: boolean;
  provedor: string;
  ambiente: string;
  cnpj?: string | null;
  inscricaoEstadual?: string | null;
  razaoSocial?: string | null;
  regimeTributario?: string | null;
  serie: number;
  cscId?: string | null;
  temCsc: boolean;
  temCertificado: boolean;
  certificadoNome?: string | null;
  certificadoValidoAte?: string | null;
  temTokenProvedor: boolean;
  cofrePronto: boolean;
  faltando: string[];
}

const soDigitos = (t: string) => t.replace(/\D/g, "");

// Nota fiscal preparada e desligada: a dona preenche os dados da loja quando contratar o provedor.
// Segredos (CSC, certificado e token) nunca voltam para a tela; campo vazio mantém o que já está guardado.
export default function FiscalDaLojaForm() {
  const { empresa, api } = useEmpresa();
  const ehDono = !!empresa?.podeAdministrar;
  const [f, setF] = useState<Fiscal | null>(null);
  const [carregando, setCarregando] = useState(true);
  const [salvando, setSalvando] = useState(false);
  const [aviso, setAviso] = useState<{ tipo: "ok" | "erro"; texto: string } | null>(null);
  const [csc, setCsc] = useState("");
  const [token, setToken] = useState("");
  const [certBase64, setCertBase64] = useState("");
  const [certNome, setCertNome] = useState("");
  const [certSenha, setCertSenha] = useState("");

  useEffect(() => {
    if (!empresa || !ehDono) {
      setCarregando(false);
      return;
    }
    api("/fiscal")
      .then((r) => (r.ok ? (r.json() as Promise<Fiscal>) : null))
      .then((d) => d && setF(d))
      .catch(() => setAviso({ tipo: "erro", texto: "Não consegui ler a configuração da nota fiscal." }))
      .finally(() => setCarregando(false));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [empresa?.id, ehDono]);

  if (!ehDono) return null;

  const mudar = (campo: keyof Fiscal) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) =>
    setF((a) => (a ? { ...a, [campo]: campo === "serie" ? Number(e.target.value) || 1 : e.target.value } : a));

  async function escolherCertificado(e: React.ChangeEvent<HTMLInputElement>) {
    const arquivo = e.target.files?.[0];
    if (!arquivo) return;
    const bytes = new Uint8Array(await arquivo.arrayBuffer());
    let binario = "";
    bytes.forEach((b) => (binario += String.fromCharCode(b)));
    setCertBase64(btoa(binario));
    setCertNome(arquivo.name);
  }

  async function salvar(e: React.FormEvent) {
    e.preventDefault();
    if (!f || salvando) return;
    setSalvando(true);
    setAviso(null);
    try {
      const r = await api("/fiscal", {
        method: "PUT",
        body: JSON.stringify({
          habilitado: f.habilitado,
          ambiente: f.ambiente,
          cnpj: soDigitos(f.cnpj ?? "") || null,
          inscricaoEstadual: soDigitos(f.inscricaoEstadual ?? "") || null,
          razaoSocial: f.razaoSocial || null,
          regimeTributario: f.regimeTributario || null,
          serie: f.serie,
          cscId: f.cscId || null,
          csc: csc.trim() || null,
          tokenProvedor: token.trim() || null,
          certificadoBase64: certBase64 || null,
          certificadoSenha: certSenha || null,
          certificadoNome: certNome || null,
        }),
      });
      const d = await r.json().catch(() => null);
      if (!r.ok) {
        setAviso({ tipo: "erro", texto: d?.mensagem ?? "Não foi possível salvar a nota fiscal." });
        return;
      }
      setF(d);
      setCsc("");
      setToken("");
      setCertBase64("");
      setCertNome("");
      setCertSenha("");
      setAviso({
        tipo: "ok",
        texto: d.habilitado
          ? "Nota fiscal ligada. Depois de cada venda aparece o botão de emitir o cupom."
          : "Configuração salva. A nota continua desligada, sem gasto.",
      });
    } catch {
      setAviso({ tipo: "erro", texto: textoSemResposta() });
    } finally {
      setSalvando(false);
    }
  }

  return (
    <section id="fiscal" className={`${cardStyle} p-5 scroll-mt-20`}>
      <h2 className="font-semibold mb-1">Nota fiscal e cupom (NFC-e)</h2>
      <p className="text-sm text-black/60 dark:text-white/60 mb-3">
        Preparado e <strong>desligado</strong>: enquanto não ligar, não emite nada e não gasta nada. Para ativar, a loja precisa de CNPJ com
        inscrição estadual, CSC da Sefaz, certificado digital A1 e conta no provedor de nota.
      </p>
      {carregando || !f ? (
        <p className="text-sm">Carregando…</p>
      ) : (
        <form onSubmit={salvar} className="grid max-w-md gap-3">
          <label className="flex items-center gap-2 text-sm font-medium">
            <input
              type="checkbox"
              checked={f.habilitado}
              onChange={(e) => setF({ ...f, habilitado: e.target.checked })}
              className="h-5 w-5"
            />
            Ligar a emissão de cupom nesta loja
          </label>
          {f.faltando.length > 0 && (
            <p className="rounded-2xl bg-amber-100 px-3 py-2 text-sm text-amber-950 dark:bg-amber-400/20 dark:text-amber-100">
              Para ligar, ainda falta: {f.faltando.join(", ")}.
            </p>
          )}
          {!f.cofrePronto && (
            <p className="text-xs text-black/60 dark:text-white/60">
              O cofre de segredos do servidor ainda não foi configurado, então CSC, certificado e token ainda não podem ser guardados.
            </p>
          )}
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="flex flex-col gap-1">
              <label htmlFor="fiscal-cnpj" className={labelStyle}>CNPJ da loja</label>
              <input id="fiscal-cnpj" value={f.cnpj ?? ""} onChange={mudar("cnpj")} inputMode="numeric" maxLength={18} autoComplete="off" className={inputStyle} />
            </div>
            <div className="flex flex-col gap-1">
              <label htmlFor="fiscal-ie" className={labelStyle}>Inscrição estadual</label>
              <input id="fiscal-ie" value={f.inscricaoEstadual ?? ""} onChange={mudar("inscricaoEstadual")} inputMode="numeric" maxLength={14} autoComplete="off" className={inputStyle} />
            </div>
            <div className="flex flex-col gap-1 sm:col-span-2">
              <label htmlFor="fiscal-razao" className={labelStyle}>Razão social</label>
              <input id="fiscal-razao" value={f.razaoSocial ?? ""} onChange={mudar("razaoSocial")} maxLength={120} autoComplete="off" className={inputStyle} />
            </div>
            <div className="flex flex-col gap-1">
              <label htmlFor="fiscal-regime" className={labelStyle}>Regime da loja</label>
              <select id="fiscal-regime" value={f.regimeTributario ?? ""} onChange={mudar("regimeTributario")} className={inputStyle}>
                <option value="">Escolher…</option>
                <option value="SimplesNacional">Simples Nacional</option>
                <option value="Mei">MEI</option>
                <option value="LucroPresumido">Lucro Presumido</option>
                <option value="LucroReal">Lucro Real</option>
              </select>
            </div>
            <div className="flex flex-col gap-1">
              <label htmlFor="fiscal-ambiente" className={labelStyle}>Ambiente</label>
              <select id="fiscal-ambiente" value={f.ambiente} onChange={mudar("ambiente")} className={inputStyle}>
                <option value="Homologacao">Teste (homologação)</option>
                <option value="Producao">Valendo (produção)</option>
              </select>
            </div>
            <div className="flex flex-col gap-1">
              <label htmlFor="fiscal-serie" className={labelStyle}>Série</label>
              <input id="fiscal-serie" type="number" min={1} max={999} value={f.serie} onChange={mudar("serie")} className={inputStyle} />
            </div>
            <div className="flex flex-col gap-1">
              <label htmlFor="fiscal-cscid" className={labelStyle}>Identificador do CSC</label>
              <input id="fiscal-cscid" value={f.cscId ?? ""} onChange={mudar("cscId")} maxLength={20} autoComplete="off" className={inputStyle} />
            </div>
            <div className="flex flex-col gap-1 sm:col-span-2">
              <label htmlFor="fiscal-csc" className={labelStyle}>CSC da Sefaz {f.temCsc ? "(já guardado; preencha só para trocar)" : ""}</label>
              <input id="fiscal-csc" type="password" value={csc} onChange={(e) => setCsc(e.target.value)} autoComplete="new-password" className={inputStyle} />
            </div>
            <div className="flex flex-col gap-1 sm:col-span-2">
              <label htmlFor="fiscal-cert" className={labelStyle}>
                Certificado A1 (.pfx) {f.temCertificado ? `— guardado${f.certificadoValidoAte ? `, válido até ${new Date(f.certificadoValidoAte).toLocaleDateString("pt-BR")}` : ""}` : ""}
              </label>
              <input id="fiscal-cert" type="file" accept=".pfx,.p12" onChange={escolherCertificado} className={inputStyle} />
            </div>
            <div className="flex flex-col gap-1">
              <label htmlFor="fiscal-cert-senha" className={labelStyle}>Senha do certificado</label>
              <input id="fiscal-cert-senha" type="password" value={certSenha} onChange={(e) => setCertSenha(e.target.value)} autoComplete="new-password" className={inputStyle} />
            </div>
            <div className="flex flex-col gap-1">
              <label htmlFor="fiscal-token" className={labelStyle}>Token do provedor {f.temTokenProvedor ? "(já guardado)" : ""}</label>
              <input id="fiscal-token" type="password" value={token} onChange={(e) => setToken(e.target.value)} autoComplete="new-password" className={inputStyle} />
            </div>
          </div>
          <p className="text-xs text-black/60 dark:text-white/60">
            CSC, certificado e token ficam guardados criptografados e nunca aparecem de volta na tela. Também cadastre o NCM (8 números) em cada
            produto: sem ele o cupom não sai.
          </p>
          {aviso && (
            <p role={aviso.tipo === "erro" ? "alert" : "status"} className={`text-sm ${aviso.tipo === "erro" ? "text-red-600" : "text-emerald-700 dark:text-emerald-400"}`}>
              {aviso.texto}
            </p>
          )}
          <button type="submit" disabled={salvando} className={botaoPrimario}>
            {salvando ? "Salvando..." : "Salvar nota fiscal"}
          </button>
        </form>
      )}
    </section>
  );
}
