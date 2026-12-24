import { useMemo, useRef, useState } from "react";
import type { Aberto, Conflito, EscolhaConflito } from "./arquivosAbertos";
import { Botao, ItemLista, Lista, Modal } from "./ui";

export type Motivo = "trocar" | "janela" | "aba";
export type EscolhaPendentes = "salvar" | "descartar" | "cancelar";

type Pergunta = { id: number } & (
  | { tipo: "pendentes"; arquivos: Aberto[]; motivo: Motivo; responder: (r: EscolhaPendentes) => void }
  | { tipo: "conflito"; arquivo: Aberto; conflito: Conflito; denovo: boolean; responder: (r: EscolhaConflito) => void }
);

const TITULOS: Record<Motivo, string> = {
  trocar: "Salvar antes de trocar de pasta?",
  janela: "Salvar antes de fechar o Icarus?",
  aba: "Salvar antes de fechar a aba?",
};

/**
 * Perguntas sobre edições não salvas, uma por vez. Se já houver uma aberta, a nova
 * responde "cancelar", para nada ser descartado sem o usuário ver.
 */
export function useModalNaoSalvo(root: string | null) {
  const [pergunta, setPergunta] = useState<Pergunta | null>(null);
  const aberta = useRef(false);
  const contador = useRef(0);

  const perguntar = useMemo(() => {
    const abrir = <R,>(montar: (id: number, responder: (r: R) => void) => Pergunta, seOcupado: R) =>
      new Promise<R>((resolve) => {
        if (aberta.current) {
          resolve(seOcupado);
          return;
        }
        aberta.current = true;
        setPergunta(
          montar(++contador.current, (r) => {
            aberta.current = false;
            setPergunta(null);
            resolve(r);
          }),
        );
      });
    return {
      aberta: () => aberta.current,
      pendentes: (arquivos: Aberto[], motivo: Motivo) =>
        abrir<EscolhaPendentes>((id, responder) => ({ id, tipo: "pendentes", arquivos, motivo, responder }), "cancelar"),
      conflito: (arquivo: Aberto, conflito: Conflito, denovo: boolean) =>
        abrir<EscolhaConflito>(
          (id, responder) => ({ id, tipo: "conflito", arquivo, conflito, denovo, responder }),
          "cancelar",
        ),
    };
  }, []);

  // Linha do arquivo; a segunda linha só aparece quando ele está numa subpasta.
  const linha = ({ path, name }: Aberto) => {
    const curto = root && path.startsWith(`${root}/`) ? path.slice(root.length + 1) : path;
    const pasta = curto.slice(0, -name.length - 1);
    return <ItemLista key={path} titulo={name} sub={pasta || undefined} textoCompleto={curto} />;
  };

  let modal = null;
  if (pergunta?.tipo === "pendentes") {
    const { id, arquivos, motivo, responder } = pergunta;
    modal = (
      <Modal
        key={id}
        aberto
        titulo={TITULOS[motivo]}
        onFechar={() => responder("cancelar")}
        rodape={
          <>
            <Botao variante="fantasma" data-autofocus onClick={() => responder("cancelar")}>
              Cancelar
            </Botao>
            <Botao variante="perigo" onClick={() => responder("descartar")}>
              Descartar
            </Botao>
            <Botao variante="primario" onClick={() => responder("salvar")}>
              {arquivos.length > 1 ? "Salvar tudo" : "Salvar"}
            </Botao>
          </>
        }
      >
        <p>{arquivos.length > 1 ? "Estes arquivos têm" : "Este arquivo tem"} alterações não salvas:</p>
        <Lista>
          {arquivos.map(linha)}
        </Lista>
      </Modal>
    );
  } else if (pergunta) {
    const { id, arquivo, conflito, denovo, responder } = pergunta;
    const apagado = conflito === "apagado";
    modal = (
      <Modal
        key={id}
        aberto
        titulo={apagado ? "O arquivo foi apagado no disco" : "O arquivo mudou no disco"}
        onFechar={() => responder("cancelar")}
        rodape={
          <>
            <Botao variante="fantasma" data-autofocus onClick={() => responder("cancelar")}>
              Cancelar
            </Botao>
            <Botao onClick={() => responder("disco")}>Usar a do disco</Botao>
            <Botao variante="primario" onClick={() => responder("minha")}>
              Manter a minha versão
            </Botao>
          </>
        }
      >
        <Lista>
          {linha(arquivo)}
        </Lista>
        {denovo && <p>O disco mudou de novo enquanto você decidia.</p>}
        <p>
          {apagado
            ? "Manter a minha versão cria o arquivo de novo. Usar a do disco fecha a aba, e o que você digitou se perde."
            : "Outra pessoa ou um agente mudou este arquivo depois que você abriu. Manter a minha versão substitui essa mudança. Usar a do disco descarta o que você digitou."}
        </p>
      </Modal>
    );
  }

  return { perguntar, modal };
}
