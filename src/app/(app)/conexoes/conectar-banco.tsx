"use client";

// Botão "Conectar banco": abre a janela oficial do Pluggy (Pluggy Connect) já no conector
// MeuPluggy. A chave usada é temporária e criada no servidor; Client ID/Secret nunca vêm
// para o navegador. No fim, os itemIds conectados são salvos e sincronizados.
import { useRef, useState, useTransition } from "react";
import { PlusIcon } from "lucide-react";
import { botao } from "@/components/comum";
import { prepararConexao, salvarBancosConectados } from "./acoes";

export function ConectarBanco() {
  const [erro, setErro] = useState<string | null>(null);
  const [abrindo, setAbrindo] = useState(false);
  const [salvando, iniciar] = useTransition();
  const itens = useRef(new Set<string>());
  const salvo = useRef(false);

  function salvar() {
    if (salvo.current || itens.current.size === 0) return;
    salvo.current = true;
    iniciar(() => salvarBancosConectados([...itens.current]));
  }

  async function abrir() {
    setErro(null);
    setAbrindo(true);
    itens.current = new Set();
    salvo.current = false;
    try {
      const prep = await prepararConexao();
      if ("erro" in prep) {
        setErro(prep.erro);
        return;
      }
      const { PluggyConnect } = await import("pluggy-connect-sdk");
      const janela = new PluggyConnect({
        connectToken: prep.token,
        language: "pt",
        ...(prep.conectorId != null ? { connectorIds: [prep.conectorId], selectedConnectorId: prep.conectorId } : {}),
        // Uma autorização do Meu Pluggy pode criar um item por banco: guarda todos que aparecerem.
        onEvent: (e) => {
          if ("item" in e && e.item?.id) itens.current.add(e.item.id);
        },
        onSuccess: ({ item }) => {
          itens.current.add(item.id);
          salvar();
        },
        onError: (e) =>
          setErro(
            e.message === "ITEM_USER_ALREADY_EXISTS"
              ? "Sua conta do Meu Pluggy já está conectada a este app (veja a lista abaixo). Para trazer o que mudou, use Sincronizar agora."
              : `O Pluggy informou um erro: ${e.message}`,
          ),
        onClose: salvar,
      });
      await janela.init();
    } catch (e) {
      setErro(e instanceof Error ? e.message : String(e));
    } finally {
      setAbrindo(false);
    }
  }

  return (
    <div className="max-w-xs space-y-2">
      <button type="button" className={botao} onClick={abrir} disabled={abrindo || salvando}>
        <PlusIcon className="size-4" />
        {salvando ? "Salvando e sincronizando…" : abrindo ? "Abrindo…" : "Conectar banco"}
      </button>
      {erro && <p className="text-xs text-rose-500">{erro}</p>}
    </div>
  );
}
