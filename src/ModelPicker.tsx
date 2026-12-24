import { useEffect, useRef, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { DEFAULT_MODEL, EFFORTS, MODELS, effortName, modelName } from "./claudeOptions";
import { Ico } from "./Icons";
import type { IconName } from "./iconSet";
import { Botao, Campo, Dica, ItemLista, Lista, MenuSegmentado, Popover, type ItemMenu } from "./ui";

/** Emblema do modelo (16 px). Terminal simples não tem emblema. */
const modelIcon = (id: string): IconName | null =>
  id.includes("opus") ? "modelo-opus" : id.includes("sonnet") ? "modelo-sonnet" : id.includes("haiku") ? "modelo-haiku" : id.includes("fable") ? "modelo-fable" : null;

/** Mostrador de esforço: 1 Mínimo, 2 Baixo, 3 Médio, 4 Alto, 5 Muito alto. "Máximo" usa o nível 5. */
const EFFORT_LEVEL: Record<string, number> = { low: 2, medium: 3, high: 4, xhigh: 5, max: 5 };
const effortIcon = (id: string): IconName | null => (EFFORT_LEVEL[id] ? (`esforco-${EFFORT_LEVEL[id]}` as IconName) : null);

const NIVEIS: ItemMenu<string>[] = EFFORTS.map((e) => ({ id: e.id, rotulo: e.name }));

type Props = {
  model: string;
  effort: string;
  onModel: (model: string) => void;
  onEffort: (effort: string) => void;
};

// A versão do CLI não muda durante a sessão do app: busca uma vez.
let versionPromise: Promise<string> | null = null;
const claudeVersion = (): Promise<string> => {
  if (!versionPromise) {
    versionPromise = invoke<string>("claude_version").catch(() => "versão indisponível");
  }
  return versionPromise;
};

/** Botão "Claude Opus 5.5 · Alto ⌃" com o popover de modelo e esforço deste terminal. */
export function ModelPicker({ model, effort, onModel, onEffort }: Props) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [version, setVersion] = useState("");
  const btnRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (open) claudeVersion().then(setVersion);
  }, [open]);

  const q = query.trim().toLowerCase();
  const shown = MODELS.filter((m) => !q || m.name.toLowerCase().includes(q) || m.id.includes(q));
  const rotulo = `Claude ${modelName(model)} · ${effortName(effort)}`;
  const emblema = modelIcon(model);
  const nivel = effortIcon(effort);

  return (
    <>
      <Dica texto={open ? "" : `${rotulo}\nModelo e esforço deste terminal`} className="model-btn-caixa">
        <Botao
          ref={btnRef}
          tamanho="p"
          className="model-btn"
          onClick={() => setOpen((v) => !v)}
          aria-haspopup="dialog"
          aria-expanded={open}
        >
          {emblema && <Ico name={emblema} size={16} className="model-emblem" />}
          {nivel && <Ico name={nivel} size={16} className="model-emblem" />}
          <span className="ui-corte">{rotulo}</span>
          <span aria-hidden="true">⌃</span>
        </Botao>
      </Dica>
      <Popover
        aberto={open}
        onFechar={() => setOpen(false)}
        ancora={btnRef}
        rotulo="Modelo e esforço"
        alinhar="fim"
        largura={320}
      >
        <div className="model-pop">
          <header>
            <h3 className="ui-titulo model-pop-titulo">
              <Ico name="assistente" size={16} className="model-emblem" />
              Claude
            </h3>
            <p className="ui-nota">{version}</p>
          </header>
          <Campo
            busca
            rotulo="Pesquisar modelos"
            rotuloOculto
            placeholder="Pesquisar modelos"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
          <Lista aria-label="Modelos" className="model-list">
            {shown.map((m) => {
              const icone = modelIcon(m.id);
              return (
                <ItemLista
                  key={m.id}
                  titulo={`Claude ${m.name}`}
                  inicio={icone ? <Ico name={icone} size={16} className="model-emblem" /> : undefined}
                  fim={m.id === DEFAULT_MODEL ? "predefinido" : undefined}
                  selecionado={m.id === model}
                  onClick={() => onModel(m.id)}
                />
              );
            })}
          </Lista>
          {shown.length === 0 && <p className="ui-nota">Nenhum modelo encontrado.</p>}
          <div className="model-effort">
            <span className="ui-nota">Esforço</span>
            <MenuSegmentado rotulo="Esforço" itens={NIVEIS} valor={effort} onMudar={onEffort} esticar />
          </div>
        </div>
      </Popover>
    </>
  );
}
