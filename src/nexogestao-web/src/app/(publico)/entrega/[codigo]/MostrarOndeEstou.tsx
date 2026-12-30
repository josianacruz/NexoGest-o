"use client";

import { useEffect, useRef, useState } from "react";
import { E } from "../../_estilo";
import { mandarLocal, pararLocal } from "../../_pedidoOnline";

const INTERVALO_MS = 20_000; // manda o ponto no máximo a cada 20 segundos

// O motoboy escolhe mostrar onde está para a loja. Só funciona com esta página aberta, só enquanto o pedido
// está a caminho, e a loja vê apenas o último ponto (some quando ele entrega ou toca em Parar).
export default function MostrarOndeEstou({ codigo, jaMostrava, encerrar }: { codigo: string; jaMostrava: boolean; encerrar: boolean }) {
  const [ligado, setLigado] = useState(false);
  const [aviso, setAviso] = useState<string | null>(null);
  const [ultimo, setUltimo] = useState<Date | null>(null);
  const vigia = useRef<number | null>(null);
  const ultimoEnvio = useRef(0);
  const telaAcesa = useRef<{ release: () => Promise<void> } | null>(null);

  function desligarGps() {
    if (vigia.current !== null) navigator.geolocation?.clearWatch(vigia.current);
    vigia.current = null;
    telaAcesa.current?.release().catch(() => {});
    telaAcesa.current = null;
  }

  useEffect(() => desligarGps, []);
  useEffect(() => {
    if (encerrar) desligarGps();
  }, [encerrar]);

  async function ligar() {
    setAviso(null);
    if (!("geolocation" in navigator)) return setAviso("Este celular não mostra a localização pelo navegador.");
    try {
      // Deixa a tela acesa enquanto mostra (com a tela apagada o celular para de mandar o ponto).
      const wl = (navigator as Navigator & { wakeLock?: { request: (t: "screen") => Promise<{ release: () => Promise<void> }> } }).wakeLock;
      telaAcesa.current = (await wl?.request("screen")) ?? null;
    } catch {
      telaAcesa.current = null;
    }
    vigia.current = navigator.geolocation.watchPosition(
      async (pos) => {
        const agora = Date.now();
        if (agora - ultimoEnvio.current < INTERVALO_MS) return;
        ultimoEnvio.current = agora;
        const r = await mandarLocal(codigo, pos.coords.latitude, pos.coords.longitude);
        if (r.ok) {
          setUltimo(new Date());
          setAviso(null);
        } else setAviso(r.mensagem);
      },
      (erro) => {
        if (erro.code === erro.PERMISSION_DENIED) {
          desligarGps();
          setLigado(false);
          setAviso("O celular não deixou. Libere a localização para este site nas configurações do navegador e toque de novo.");
        } else setAviso("Procurando o sinal do GPS…");
      },
      { enableHighAccuracy: true, maximumAge: 15_000, timeout: 30_000 },
    );
    setLigado(true);
  }

  async function parar() {
    desligarGps();
    setLigado(false);
    ultimoEnvio.current = 0;
    await pararLocal(codigo);
    setUltimo(null);
  }

  return (
    <section className={`${E.cartao} space-y-3 p-5`}>
      <p className={`font-semibold ${E.texto}`}>📍 Mostrar onde estou para a loja</p>
      {ligado ? (
        <>
          <p className={`text-sm ${E.ok}`}>
            A loja está vendo onde você está{ultimo ? ` (atualizado às ${ultimo.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" })})` : ""}.
          </p>
          <p className={`text-xs ${E.suave}`}>Deixe esta página aberta. Some sozinho quando você tocar em Entreguei.</p>
          <button type="button" className={E.botaoContorno} onClick={parar}>
            Parar de mostrar
          </button>
        </>
      ) : (
        <>
          <p className={`text-sm ${E.suave}`}>
            {jaMostrava
              ? "A loja ainda vê o último ponto que você mandou. Toque para continuar mostrando."
              : "Só a loja vê, só durante esta entrega. Ninguém guarda por onde você passou."}
          </p>
          <button type="button" className={E.botaoVerde} onClick={ligar}>
            Mostrar onde estou
          </button>
        </>
      )}
      {aviso && <p className={`text-sm ${E.erro}`}>{aviso}</p>}
    </section>
  );
}
