"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { combinaComBusca } from "../../../lib/buscaDeLoja";
import { API_URL, apiFetch, textoDoErro } from "../../../lib/api";
import { separarNomeEslogan } from "../../../lib/modulos";
import { useEmpresa } from "../../_suave/EmpresaContext";
import Folha from "../../_suave/Folha";
import { SUAVE } from "../../_suave/tokens";
import { esquecerMinhasEmpresas } from "../../../lib/minhasEmpresas";
import { mostrarTelefone } from "../../../lib/telefone";

interface EmpresaAdmin {
  id: number;
  nome: string;
  tipoNegocio: string | null;
  nicho: string;
  dataCriacao: string;
  perfil: "Salao" | "Loja" | "Deposito" | "Alimentacao" | "ServicosGerais" | "Completo" | "Personalizado";
  modulos: string[];
  donos: string[];
  telefones?: string[];
}

interface UsoEmpresa {
  id: number;
  clientes: number;
  produtos: number;
  servicos: number;
  vendas: number;
  agendamentos: number;
  fotos: number;
  fotosBytes: number;
  diasDeTesteRestantes: number;
  ultimaAtividade: string | null;
}

interface UsoDoServidor {
  bancoBytes: number | null;
  bancoLimiteBytes: number;
  totalEmpresas: number;
  totalUsuarios: number;
  maxUsuarios: number;
  novasEm7Dias: number;
  alertaNoCelularConfigurado: boolean;
  empresas: UsoEmpresa[];
}

const mb = (bytes: number) => (bytes / 1024 / 1024).toLocaleString("pt-BR", { maximumFractionDigits: 1 });

type PerfilAplicavel = "Salao" | "Loja" | "Deposito" | "Alimentacao" | "ServicosGerais" | "Completo";

// Perfis de acesso (mesma regra do servidor): o que cada tipo de cliente enxerga.
const PERFIS: Record<PerfilAplicavel, { nome: string; descricao: string; modulos: string[] }> = {
  Salao: { nome: "Beleza", descricao: "Agenda e agendamento público, clientes, serviços e tabela, cobranças, promoções e Stories, relatórios.", modulos: ["Clientes", "Agenda", "Servicos", "Cobrancas", "Marketing", "Financeiro"] },
  Alimentacao: { nome: "Alimentação", descricao: "Comandas, cardápio, estoque, vendas e caixa, clientes, cobranças, marketing, relatórios. Sem agenda.", modulos: ["Clientes", "Produtos", "Vendas", "Comandas", "Cobrancas", "Marketing", "Financeiro"] },
  Loja: { nome: "Varejo", descricao: "Estoque, vendas e caixa, clientes, cobranças, interesses, marketing, relatórios.", modulos: ["Clientes", "Produtos", "Vendas", "Cobrancas", "Marketing", "Interesses", "Financeiro"] },
  Deposito: { nome: "Depósito", descricao: "Loja inteira (estoque, vendas e caixa, interesses) mais comandas e entregas com motoboy.", modulos: ["Clientes", "Produtos", "Vendas", "Comandas", "Cobrancas", "Marketing", "Interesses", "Financeiro"] },
  ServicosGerais: { nome: "Serviços gerais", descricao: "Agenda, clientes, serviços, vendas, cobranças, marketing, relatórios.", modulos: ["Clientes", "Agenda", "Servicos", "Vendas", "Cobrancas", "Marketing", "Financeiro"] },
  Completo: { nome: "Completo", descricao: "Todos os módulos (menos Afiliados e Chamar de volta, que são ligados à parte).", modulos: ["Clientes", "Produtos", "Vendas", "Comandas", "Cobrancas", "Agenda", "Servicos", "Marketing", "Financeiro", "Interesses"] },
};

const ROTULO: Record<string, string> = {
  Clientes: "Clientes",
  Produtos: "Estoque",
  Vendas: "Vendas e caixa",
  Comandas: "Comandas",
  Cobrancas: "Cobranças",
  Agenda: "Agenda",
  Servicos: "Serviços e tabela",
  Marketing: "Promoções e Stories",
  Financeiro: "Relatórios",
  Interesses: "Interesses",
  Afiliados: "Afiliados",
  ChamarDeVolta: "Chamar de volta",
  Deposito: "Depósito (estoque)",
};

const NOME_PERFIL: Record<string, string> = { Salao: "Beleza", Loja: "Varejo", Deposito: "Depósito", Alimentacao: "Alimentação", ServicosGerais: "Serviços gerais", Completo: "Completo", Personalizado: "Personalizado" };

// Console da administradora máster: todas as empresas, o perfil de cada uma e atalho para entrar no ambiente dela.
export default function AdminPage() {
  const { empresa, ehAdmin, carregando, trocarEmpresa, lojaEscolhida } = useEmpresa();
  const [lista, setLista] = useState<EmpresaAdmin[]>([]);
  const [erro, setErro] = useState<string | null>(null);
  const [aviso, setAviso] = useState<string | null>(null);
  const [aplicando, setAplicando] = useState<{ empresa: EmpresaAdmin; perfil: PerfilAplicavel } | null>(null);
  const [salvando, setSalvando] = useState(false);
  const [uso, setUso] = useState<UsoDoServidor | null>(null);
  const [busca, setBusca] = useState("");

  const token = () => localStorage.getItem("nexo_token") ?? "";

  const carregar = useCallback(async () => {
    try {
      const res = await apiFetch(`${API_URL}/api/admin/empresas`, { headers: { Authorization: `Bearer ${token()}` } });
      if (res.status === 403) return setErro("Esta área é só da administradora, com o código do app autenticador ligado. Se for você, ligue em Configurações > Segurança da conta (endereço /seguranca) e entre de novo.");
      if (!res.ok) return setErro("Não consegui carregar as empresas. Tente de novo.");
      setLista(await res.json());
      setErro(null);
      // Uso do servidor (um extra: se falhar, o resto da tela continua funcionando)
      const r2 = await apiFetch(`${API_URL}/api/admin/uso`, { headers: { Authorization: `Bearer ${token()}` } }).catch(() => null);
      if (r2?.ok) setUso(await r2.json());
    } catch (e) {
      setErro(textoDoErro(e, "Não consegui carregar as empresas."));
    }
  }, []);

  useEffect(() => {
    if (ehAdmin) carregar();
  }, [ehAdmin, carregar]);

  async function aplicar() {
    if (!aplicando || salvando) return;
    setSalvando(true);
    try {
      esquecerMinhasEmpresas(); // módulos da empresa mudam: as telas buscam a lista nova
      const res = await apiFetch(`${API_URL}/api/admin/empresas/${aplicando.empresa.id}/perfil`, {
        method: "PUT",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token()}` },
        body: JSON.stringify({ perfil: aplicando.perfil }),
      });
      const d = await res.json().catch(() => null);
      if (!res.ok) {
        setErro(d?.mensagem ?? "Não foi possível aplicar o perfil.");
      } else {
        setAviso(`Perfil “${PERFIS[aplicando.perfil].nome}” aplicado em ${separarNomeEslogan(aplicando.empresa.nome).nome}. Quem estiver com a tela aberta vê a mudança ao recarregar.`);
        await carregar();
      }
      setAplicando(null);
    } catch (e) {
      setErro(textoDoErro(e, "Não foi possível aplicar o perfil."));
    } finally {
      setSalvando(false);
    }
  }

  // "Chamar de volta" e "Afiliados" são ligados à parte, empresa por empresa (não vêm em nenhum perfil).
  async function alternarModuloAParte(e: EmpresaAdmin, modulo: "ChamarDeVolta" | "Afiliados" | "Deposito") {
    if (salvando) return;
    const nome = ROTULO[modulo] ?? modulo;
    const ligar = !e.modulos.includes(modulo);
    setSalvando(true);
    setErro(null);
    try {
      esquecerMinhasEmpresas();
      const res = await apiFetch(`${API_URL}/api/empresas/${e.id}/modulos`, {
        method: "PUT",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token()}` },
        body: JSON.stringify({ modulos: [{ modulo, habilitado: ligar }] }),
      });
      if (!res.ok) setErro(`Não foi possível mudar o ${nome}.`);
      else {
        setAviso(`${nome} ${ligar ? "ligado" : "desligado"} em ${separarNomeEslogan(e.nome).nome}.`);
        await carregar();
      }
    } catch (err) {
      setErro(textoDoErro(err, `Não foi possível mudar o ${nome}.`));
    } finally {
      setSalvando(false);
    }
  }

  if (carregando) return null;
  if (!ehAdmin) {
    return (
      <main className="mx-auto w-full max-w-3xl px-4 py-10 sm:px-6">
        <p className={`${SUAVE.cartao} p-5 text-sm ${SUAVE.textoSuave}`}>Esta área é só da administradora do sistema.</p>
      </main>
    );
  }

  const filtradas = lista.filter((e) => combinaComBusca(busca, [separarNomeEslogan(e.nome).nome, ...e.donos, ...(e.telefones ?? [])]));
  const desligaria = aplicando ? aplicando.empresa.modulos.filter((m) => m !== "Afiliados" && m !== "ChamarDeVolta" && m !== "Deposito" && !PERFIS[aplicando.perfil].modulos.includes(m)) : [];
  const ligaria = aplicando ? PERFIS[aplicando.perfil].modulos.filter((m) => !aplicando.empresa.modulos.includes(m)) : [];

  return (
    <main className="mx-auto w-full max-w-5xl space-y-5 px-4 py-6 sm:px-6">
      <div>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h1 className="text-2xl font-bold tracking-tight">Administração</h1>
          <div className="flex flex-wrap gap-2">
            <Link href="/admin/novos-clientes" className={SUAVE.botaoSecundario}>
              🆕 Novos clientes
            </Link>
            <Link href="/admin/monitor" className={SUAVE.botaoSecundario}>
              📈 Monitor
            </Link>
          </div>
        </div>
        <p className={`text-sm ${SUAVE.textoSuave}`}>Todas as empresas do sistema. Escolha o perfil de acesso de cada uma ou entre no ambiente dela para testar e dar suporte.</p>
      </div>

      {erro && (
        <p role="alert" className={`rounded-2xl p-3 text-sm ${SUAVE.seloErro}`}>
          {erro}
        </p>
      )}
      {aviso && (
        <p role="status" className={`rounded-2xl p-3 text-sm ${SUAVE.seloOk}`}>
          {aviso}
        </p>
      )}

      {uso && <PainelDeUso uso={uso} />}

      <div>
        <label htmlFor="busca-loja" className={SUAVE.rotulo}>
          Procurar loja
        </label>
        <input id="busca-loja" type="search" className={SUAVE.campo} value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Buscar loja (/ mostra todas)" autoComplete="off" />
        {busca.trim() && <p className={`mt-1 text-xs ${SUAVE.textoFraco}`}>{filtradas.length === 0 ? "Nenhuma loja com esse nome." : `${filtradas.length} de ${lista.length} lojas`}</p>}
      </div>

      <ul className="grid grid-cols-1 gap-3 lg:grid-cols-2">
        {filtradas.map((e) => (
          <li key={e.id} className={`${SUAVE.cartao} flex min-w-0 flex-col gap-3 p-4`}>
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <p className="break-words font-semibold">{separarNomeEslogan(e.nome).nome}</p>
                <p className={`truncate text-xs ${SUAVE.textoFraco}`}>{e.donos.length ? e.donos.join(", ") : "sem Dono cadastrado"}</p>
                {(e.telefones ?? []).map((t) => (
                  <a key={t} href={`https://wa.me/${t}`} target="_blank" rel="noopener noreferrer" className="block text-xs font-semibold text-emerald-700 hover:underline dark:text-emerald-300">
                    📞 {mostrarTelefone(t)}
                  </a>
                ))}
              </div>
              <span className={`${SUAVE.selo} shrink-0 ${e.perfil === "Personalizado" ? SUAVE.seloAviso : SUAVE.seloInfo}`}>{NOME_PERFIL[e.perfil]}</span>
            </div>

            <p className={`text-xs ${SUAVE.textoSuave}`}>{e.modulos.map((m) => ROTULO[m] ?? m).join(" · ") || "Nenhum módulo ligado"}</p>

            {uso?.empresas.find((x) => x.id === e.id) && <UsoDaEmpresa u={uso.empresas.find((x) => x.id === e.id)!} />}

            <fieldset>
              <legend className={SUAVE.rotulo}>Perfil de acesso</legend>
              <div className="flex flex-wrap gap-2">
                {(Object.keys(PERFIS) as PerfilAplicavel[]).map((p) => (
                  <button key={p} type="button" aria-pressed={e.perfil === p} onClick={() => e.perfil !== p && setAplicando({ empresa: e, perfil: p })} className={e.perfil === p ? SUAVE.chipAtivo : SUAVE.chip}>
                    {PERFIS[p].nome}
                  </button>
                ))}
              </div>
            </fieldset>

            {e.tipoNegocio === "Beleza" && (
              <button type="button" role="switch" aria-checked={e.modulos.includes("ChamarDeVolta")} disabled={salvando} onClick={() => alternarModuloAParte(e, "ChamarDeVolta")} className={`${e.modulos.includes("ChamarDeVolta") ? SUAVE.chipAtivo : SUAVE.chip} self-start`}>
                💌 Chamar de volta: {e.modulos.includes("ChamarDeVolta") ? "ligado" : "desligado"}
              </button>
            )}
            <button type="button" role="switch" aria-checked={e.modulos.includes("Deposito")} disabled={salvando} onClick={() => alternarModuloAParte(e, "Deposito")} className={`${e.modulos.includes("Deposito") ? SUAVE.chipAtivo : SUAVE.chip} self-start`}>
              🏬 Depósito (estoque): {e.modulos.includes("Deposito") ? "ligado" : "desligado"}
            </button>
            <button type="button" role="switch" aria-checked={e.modulos.includes("Afiliados")} disabled={salvando} onClick={() => alternarModuloAParte(e, "Afiliados")} className={`${e.modulos.includes("Afiliados") ? SUAVE.chipAtivo : SUAVE.chip} self-start`}>
              🎥 Afiliados TikTok: {e.modulos.includes("Afiliados") ? "ligado" : "desligado"}
            </button>

            <button type="button" onClick={() => trocarEmpresa(e.id)} disabled={lojaEscolhida && empresa?.id === e.id} className={`${SUAVE.botaoSecundario} mt-auto`}>
              {lojaEscolhida && empresa?.id === e.id ? "Você está nesta loja" : "Entrar nesta loja"}
            </button>
          </li>
        ))}
      </ul>

      {aplicando && (
        <Folha titulo={`Aplicar perfil “${PERFIS[aplicando.perfil].nome}”?`} subtitulo={separarNomeEslogan(aplicando.empresa.nome).nome} aoFechar={() => setAplicando(null)}>
          <div className="grid gap-4">
            <p className={`text-sm ${SUAVE.textoSuave}`}>{PERFIS[aplicando.perfil].descricao}</p>
            {ligaria.length > 0 && (
              <p className={`rounded-2xl p-3 text-sm ${SUAVE.seloOk}`}>
                <strong>Passa a aparecer:</strong> {ligaria.map((m) => ROTULO[m] ?? m).join(", ")}
              </p>
            )}
            {desligaria.length > 0 && (
              <p className={`rounded-2xl p-3 text-sm ${SUAVE.seloAviso}`}>
                <strong>Deixa de aparecer para a cliente:</strong> {desligaria.map((m) => ROTULO[m] ?? m).join(", ")}. Os dados não são apagados; voltam se o módulo for ligado de novo.
              </p>
            )}
            {ligaria.length === 0 && desligaria.length === 0 && <p className={`text-sm ${SUAVE.textoSuave}`}>Nada muda nos módulos; só o tipo de loja é ajustado.</p>}
            <div className="flex gap-2">
              <button type="button" onClick={() => setAplicando(null)} className={`${SUAVE.botaoSecundario} flex-1`}>
                Cancelar
              </button>
              <button type="button" onClick={aplicar} disabled={salvando} className={`${SUAVE.botaoPrimario} flex-1`}>
                {salvando ? "Aplicando…" : "Aplicar"}
              </button>
            </div>
          </div>
        </Folha>
      )}
    </main>
  );
}

// Quanto do banco gratuito já foi usado, quantas contas existem e se o aviso no celular está ligado.
function PainelDeUso({ uso }: { uso: UsoDoServidor }) {
  const pct = uso.bancoBytes != null ? Math.min(100, (uso.bancoBytes / uso.bancoLimiteBytes) * 100) : null;
  const cor = pct == null ? "bg-slate-300" : pct >= 90 ? "bg-rose-500" : pct >= 70 ? "bg-amber-500" : "bg-emerald-500";
  return (
    <section className={`${SUAVE.cartao} grid gap-3 p-4`} aria-label="Uso do servidor">
      <h2 className="font-semibold">Uso do servidor</h2>
      <div>
        <div className="mb-1 flex justify-between text-sm">
          <span>Banco de dados</span>
          <span className="font-semibold">{uso.bancoBytes != null ? `${mb(uso.bancoBytes)} MB de ${mb(uso.bancoLimiteBytes)} MB (${pct!.toFixed(0)}%)` : "indisponível"}</span>
        </div>
        <div className="h-3 w-full overflow-hidden rounded-full bg-slate-200 dark:bg-slate-700" role="progressbar" aria-valuenow={Math.round(pct ?? 0)} aria-valuemin={0} aria-valuemax={100} aria-label="Banco de dados usado">
          <div className={`h-full ${cor}`} style={{ width: `${pct ?? 0}%` }} />
        </div>
        {pct != null && pct >= 70 && <p className={`mt-1 text-xs ${pct >= 90 ? "text-rose-700 dark:text-rose-300" : "text-amber-700 dark:text-amber-300"}`}>O banco está enchendo. Veja quem mais usa abaixo antes de o limite estourar.</p>}
      </div>
      <div className="grid grid-cols-3 gap-2 text-center">
        <div className={`${SUAVE.seloNeutro} rounded-2xl p-2`}>
          <p className="text-lg font-bold">{uso.totalEmpresas}</p>
          <p className="text-xs">empresas</p>
        </div>
        <div className={`${SUAVE.seloNeutro} rounded-2xl p-2`}>
          <p className="text-lg font-bold">
            {uso.totalUsuarios}/{uso.maxUsuarios}
          </p>
          <p className="text-xs">contas (limite)</p>
        </div>
        <div className={`${SUAVE.seloNeutro} rounded-2xl p-2`}>
          <p className="text-lg font-bold">{uso.novasEm7Dias}</p>
          <p className="text-xs">novas em 7 dias</p>
        </div>
      </div>
      <p className={`text-xs ${SUAVE.textoSuave}`}>
        {uso.alertaNoCelularConfigurado
          ? "Aviso no celular ligado: você recebe uma notificação a cada conta nova e quando o banco passa de 70% e de 90%."
          : "Aviso no celular desligado. Para ligar: instale o app gratuito ntfy, assine um tópico com nome longo e aleatório e crie no Render a variável Alertas__NtfyTopico com esse nome."}{" "}
        Quando as contas chegam ao limite, novos cadastros ficam fechados até você aumentar Limites__MaxUsuarios no Render.
      </p>
    </section>
  );
}

function UsoDaEmpresa({ u }: { u: UsoEmpresa }) {
  const ultima = u.ultimaAtividade ? new Date(u.ultimaAtividade).toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit" }) : "nunca";
  return (
    <p className={`text-xs ${SUAVE.textoFraco}`}>
      {u.clientes} clientes · {u.vendas} vendas · {u.agendamentos} agendamentos · {u.fotos} fotos ({mb(u.fotosBytes)} MB) · última atividade {ultima} · teste: {u.diasDeTesteRestantes === 0 ? "terminou" : `${u.diasDeTesteRestantes} dias`}
    </p>
  );
}
