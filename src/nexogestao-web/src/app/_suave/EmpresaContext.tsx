"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { API_URL, apiFetch, textoDoErro } from "../../lib/api";
import { CHAVE_EMPRESA_ATIVA, definirEmpresaAtiva, empresaAtivaId, escolherEmpresa } from "../../lib/empresaAtiva";
import { EMPRESAS_TEMA_CLARO, definirPadraoClaroDaEmpresa } from "../../lib/tema";
import { buscarMinhasEmpresas } from "../../lib/minhasEmpresas";
import { UM_MINUTO, iniciarAtualizacao } from "../../lib/atualizarSozinho";
import type { AcessoDaLoja } from "../../lib/testeGratis";
import { CHAVE_VER_COMO_CLIENTE, instalarCabecalhoVerComoCliente, verComoClienteGuardado } from "../../lib/verComoCliente";

export interface EmpresaAtual {
  id: number;
  nome: string;
  modulos: string[]; // o que ESTA pessoa enxerga agora (a administradora vê tudo, ou só o da empresa em "ver como a cliente")
  modulosDaEmpresa: string[]; // o que a empresa realmente tem ligado
  papel: string; // Dono, Gerente, Atendente ou "Admin" (administradora máster em modo suporte)
  podeAdministrar: boolean; // Dono da empresa ou administradora máster
  comandasHabilitadas: boolean;
  nicho: "Alimentos" | "Moda" | "BelezaServicos" | "Outros";
  tipoNegocio: string | null; // Beleza, Alimentacao, Comercio, Saude, Servicos (ou null em empresa antiga)
  precisaEscolherTipo: boolean; // empresa nova que ainda não escolheu o tipo de negócio (primeiro acesso)
  acesso: AcessoDaLoja | null; // teste grátis: quantos dias faltam e se a loja está parada
}

export interface EmpresaDaLista {
  id: number;
  nome: string;
  papel: string;
}

export interface Avisos {
  naoLidas: number; // avisos do sininho (agenda, estoque e fiado)
  vencidas: number; // cobranças vencidas
  interessesNovos: number;
  avaliacoesNovas: number; // pedidos de avaliação por foto esperando a resposta da dona
}

interface Contexto {
  empresa: EmpresaAtual | null;
  empresas: EmpresaDaLista[]; // todas as que a pessoa pode usar (a administradora máster vê todas do sistema)
  ehAdmin: boolean;
  modoSuporte: boolean; // administradora olhando uma empresa que não é dela
  verComoCliente: boolean; // administradora vendo só os módulos que a empresa realmente tem
  alternarVerComoCliente: () => void;
  trocarEmpresa: (id: number) => void;
  lojaEscolhida: boolean; // a administradora entrou numa loja (Entrar neste ambiente); sem isso, o lugar dela é a Administração
  sairDoModoSuporte: () => void;
  avisos: Avisos;
  carregando: boolean;
  erro: string | null;
  // Chamada autenticada para /api/empresas/{id}{caminho}.
  api: (caminho: string, init?: RequestInit) => Promise<Response>;
}

const Ctx = createContext<Contexto | null>(null);

// Para componentes que também existem fora do visual suave (ex.: o menu antigo): devolve null em vez de lançar erro.
export function useEmpresaOpcional() {
  return useContext(Ctx);
}

export function useEmpresa() {
  const c = useContext(Ctx);
  if (!c) throw new Error("useEmpresa fora do EmpresaProvider");
  return c;
}

interface EmpresaApi {
  id: number;
  nome: string;
  papel?: string;
  ehAdmin?: boolean;
  modulos?: string[];
  modulosDaEmpresa?: string[];
  comandasHabilitadas?: boolean;
  nicho?: EmpresaAtual["nicho"];
  tipoNegocio?: string | null;
  precisaEscolherTipo?: boolean;
  acesso?: AcessoDaLoja | null;
}

// Carrega a empresa em uso uma vez para todo o painel (menu, stories, agenda e clientes usam o mesmo contexto).
export function EmpresaProvider({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const [brutas, setBrutas] = useState<EmpresaApi[]>([]);
  const [ativaId, setAtivaId] = useState<number | null>(null);
  const [verComoCliente, setVerComoCliente] = useState(true); // padrão: a administradora vê a loja como a dona
  const [lojaEscolhida, setLojaEscolhida] = useState(false);
  const [carregando, setCarregando] = useState(true);
  const [erro, setErro] = useState<string | null>(null);
  const [avisos, setAvisos] = useState<Avisos>({ naoLidas: 0, vencidas: 0, interessesNovos: 0, avaliacoesNovas: 0 });

  useEffect(() => {
    instalarCabecalhoVerComoCliente(API_URL);
    try {
      setVerComoCliente(verComoClienteGuardado(localStorage.getItem(CHAVE_VER_COMO_CLIENTE)));
    } catch {
      /* ignora: fica no padrão (ver como a cliente) */
    }
    const token = localStorage.getItem("nexo_token");
    if (!token) {
      router.push("/login");
      return;
    }
    (async () => {
      try {
        const res = await buscarMinhasEmpresas(token);
        if (res.status === 401) {
          router.push("/login");
          return;
        }
        const lista: EmpresaApi[] = await res.json();
        if (lista.length === 0) {
          // Criou a conta mas não terminou o cadastro do negócio (internet caiu, fechou a tela): termina agora.
          router.replace("/cadastro?continuar=1");
          return;
        }
        const e = escolherEmpresa(lista);
        const guardada = empresaAtivaId();
        const ehAdminDaLista = lista.some((x) => x.ehAdmin);
        // A administradora só "está numa loja" quando entrou nela de propósito; senão o lugar dela é a Administração.
        setLojaEscolhida(!ehAdminDaLista || (guardada !== null && guardada === e.id));
        if (!ehAdminDaLista) definirEmpresaAtiva(e.id); // as telas antigas leem esta mesma escolha
        setBrutas(lista);
        setAtivaId(e.id);
        // Padrão claro só para empresas que pediram (por Id); nunca sobrescreve a escolha da pessoa.
        definirPadraoClaroDaEmpresa(EMPRESAS_TEMA_CLARO.includes(e.id));
      } catch (err) {
        setErro(textoDoErro(err, "Não consegui falar com o servidor. Tente de novo em instantes."));
      } finally {
        setCarregando(false);
      }
    })();
  }, []);

  // Quando o app volta para a frente (celular: o app instalado fica aberto por trás e não recarrega), busca de novo o
  // ramo e os módulos. Assim uma troca de ramo feita em Configurações ou pela administradora aparece no menu sem
  // precisar fechar o app de vez.
  useEffect(() => {
    const atualizar = async () => {
      if (document.visibilityState !== "visible") return;
      const token = localStorage.getItem("nexo_token");
      if (!token) return;
      try {
        const res = await buscarMinhasEmpresas(token);
        if (!res.ok) return;
        const lista: EmpresaApi[] = await res.json();
        if (lista.length > 0) setBrutas((antes) => (JSON.stringify(antes) === JSON.stringify(lista) ? antes : lista));
      } catch {
        /* sem internet: fica com o que já tinha */
      }
    };
    document.addEventListener("visibilitychange", atualizar);
    window.addEventListener("pageshow", atualizar);
    return () => {
      document.removeEventListener("visibilitychange", atualizar);
      window.removeEventListener("pageshow", atualizar);
    };
  }, []);

  // Sinal leve de "estou com o sistema aberto" a cada 2 minutos, só com a tela à vista. Serve para o "Online agora"
  // da administradora. Não busca nada e falha em silêncio.
  useEffect(() => {
    const sinal = () => {
      const token = localStorage.getItem("nexo_token");
      if (!token) return;
      fetch(`${API_URL}/api/presenca`, { method: "POST", headers: { Authorization: `Bearer ${token}` }, keepalive: true }).catch(() => {});
    };
    sinal();
    return iniciarAtualizacao(sinal, 2 * UM_MINUTO);
  }, []);

  const ehAdmin = brutas.some((e) => e.ehAdmin);

  const empresa = useMemo<EmpresaAtual | null>(() => {
    const e = brutas.find((x) => x.id === ativaId);
    if (!e) return null;
    const daEmpresa = e.modulosDaEmpresa ?? e.modulos ?? [];
    const modulos = e.ehAdmin && verComoCliente ? daEmpresa : (e.modulos ?? []);
    return {
      id: e.id,
      nome: e.nome,
      modulos,
      modulosDaEmpresa: daEmpresa,
      papel: e.papel ?? "",
      podeAdministrar: !!e.ehAdmin || e.papel === "Dono",
      comandasHabilitadas: e.comandasHabilitadas ?? true,
      nicho: e.nicho ?? "Outros",
      tipoNegocio: e.tipoNegocio ?? null,
      precisaEscolherTipo: !!e.precisaEscolherTipo && e.papel === "Dono",
      acesso: e.acesso ?? null,
    };
  }, [brutas, ativaId, verComoCliente]);

  // Avisos do menu (um extra; falha em silêncio), recarregados quando a empresa em uso muda.
  useEffect(() => {
    if (!empresa) return;
    const token = localStorage.getItem("nexo_token") ?? "";
    const h = { headers: { Authorization: `Bearer ${token}` } };
    const base = `${API_URL}/api/empresas/${empresa.id}`;
    const m = empresa.modulos;
    let vivo = true;
    const buscar = async () => {
      const [n, i, c, a] = await Promise.all([
        m.includes("Agenda") || m.includes("Produtos") || m.includes("Cobrancas") ? fetch(`${base}/notificacoes/nao-lidas`, h).then((r) => (r.ok ? r.json() : null)).catch(() => null) : null,
        m.includes("Interesses") ? fetch(`${base}/interesses?status=Novo`, h).then((r) => (r.ok ? r.json() : null)).catch(() => null) : null,
        m.includes("Cobrancas") ? fetch(`${base}/contas-receber/resumo`, h).then((r) => (r.ok ? r.json() : null)).catch(() => null) : null,
        m.includes("Agenda") ? fetch(`${base}/avaliacoes/aguardando`, h).then((r) => (r.ok ? r.json() : null)).catch(() => null) : null,
      ]);
      if (vivo) setAvisos({ naoLidas: n?.quantidade ?? 0, interessesNovos: Array.isArray(i) ? i.length : 0, vencidas: c?.quantidadeVencidas ?? 0, avaliacoesNovas: a?.quantidade ?? 0 });
    };
    buscar();
    // Os números do menu (avisos, avaliações, interesses) se atualizam sozinhos a cada minuto.
    const parar = iniciarAtualizacao(() => void buscar());
    return () => {
      vivo = false;
      parar();
    };
  }, [empresa?.id]);

  const api = useCallback(
    (caminho: string, init?: RequestInit) => {
      const token = localStorage.getItem("nexo_token") ?? "";
      return apiFetch(`${API_URL}/api/empresas/${empresa?.id}${caminho}`, {
        ...init,
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}`, ...(init?.headers ?? {}) },
      });
    },
    [empresa?.id]
  );

  const trocarEmpresa = useCallback((id: number) => {
    definirEmpresaAtiva(id);
    try {
      localStorage.removeItem(CHAVE_VER_COMO_CLIENTE); // ao entrar numa loja, começa sempre vendo como a cliente
    } catch {
      /* ignora */
    }
    // Recarrega a tela: todas as páginas (inclusive as que carregam os próprios dados) passam a usar a empresa nova.
    window.location.assign("/inicio");
  }, []);

  // "Sair da loja": esquece a loja escolhida e a caixinha deste aparelho e volta para a Administração.
  const sairDoModoSuporte = useCallback(() => {
    try {
      localStorage.removeItem(CHAVE_EMPRESA_ATIVA);
      localStorage.removeItem(CHAVE_VER_COMO_CLIENTE);
    } catch {
      /* ignora */
    }
    window.location.assign("/admin");
  }, []);

  const alternarVerComoCliente = useCallback(() => {
    setVerComoCliente((v) => {
      try {
        localStorage.setItem(CHAVE_VER_COMO_CLIENTE, v ? "0" : "1");
      } catch {
        /* ignora */
      }
      return !v;
    });
  }, []);

  const empresas = useMemo<EmpresaDaLista[]>(() => brutas.map((e) => ({ id: e.id, nome: e.nome, papel: e.papel ?? "" })), [brutas]);
  const modoSuporte = !!empresa && ehAdmin && empresa.papel === "Admin";

  const valor = useMemo(
    () => ({ empresa, empresas, ehAdmin, modoSuporte, verComoCliente, alternarVerComoCliente, trocarEmpresa, lojaEscolhida, sairDoModoSuporte, avisos, carregando, erro, api }),
    [empresa, empresas, ehAdmin, modoSuporte, verComoCliente, alternarVerComoCliente, trocarEmpresa, lojaEscolhida, sairDoModoSuporte, avisos, carregando, erro, api]
  );
  return <Ctx.Provider value={valor}>{children}</Ctx.Provider>;
}
