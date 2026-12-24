import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { invoke } from "@tauri-apps/api/core";
import { DEFAULT_MODEL, EFFORTS, MODELS, effortName, modelName } from "./claudeOptions";
import { Ico } from "./Icons";
import type { IconName } from "./iconSet";

/** Emblema do modelo (16 px). Terminal comum não tem emblema. */
const modelIcon = (id: string): IconName | null =>
  id.includes("opus") ? "modelo-opus" : id.includes("sonnet") ? "modelo-sonnet" : id.includes("haiku") ? "modelo-haiku" : id.includes("fable") ? "modelo-fable" : null;

/** Mostrador de esforço: 1 Mínimo, 2 Baixo, 3 Médio, 4 Alto, 5 Muito alto. "Máximo" usa o nível 5. */
const EFFORT_LEVEL: Record<string, number> = { low: 2, medium: 3, high: 4, xhigh: 5, max: 5 };
const effortIcon = (id: string): IconName | null => (EFFORT_LEVEL[id] ? (`esforco-${EFFORT_LEVEL[id]}` as IconName) : null);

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
  const [pos, setPos] = useState({ top: 0, right: 0 });
  const btnRef = useRef<HTMLButtonElement>(null);
  const popRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (open) claudeVersion().then(setVersion);
  }, [open]);

  // Fecha com Esc e com clique fora do botão e do popover.
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    const onPointer = (e: PointerEvent) => {
      const target = e.target as Node;
      if (popRef.current?.contains(target) || btnRef.current?.contains(target)) return;
      setOpen(false);
    };
    window.addEventListener("keydown", onKey);
    window.addEventListener("pointerdown", onPointer);
    return () => {
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("pointerdown", onPointer);
    };
  }, [open]);

  const toggle = () => {
    if (!open && btnRef.current) {
      const r = btnRef.current.getBoundingClientRect();
      setPos({ top: r.bottom + 6, right: window.innerWidth - r.right });
    }
    setOpen((v) => !v);
  };

  const q = query.trim().toLowerCase();
  const shown = MODELS.filter((m) => !q || m.name.toLowerCase().includes(q) || m.id.includes(q));

  return (
    <>
      <button
        ref={btnRef}
        className="model-btn"
        onClick={toggle}
        aria-haspopup="dialog"
        aria-expanded={open}
        title="Modelo e esforço deste terminal"
      >
        <span className="model-chip-label">
          {modelIcon(model) && <Ico name={modelIcon(model)!} size={16} className="model-emblem" />}
          {effortIcon(effort) && <Ico name={effortIcon(effort)!} size={16} className="model-emblem" />}
          Claude {modelName(model)} · {effortName(effort)}
        </span>
        <span className="model-caret" aria-hidden>
          ⌃
        </span>
      </button>
      {open &&
        createPortal(
          <div
            ref={popRef}
            className="model-pop glass"
            role="dialog"
            aria-label="Modelo e esforço"
            style={{ top: pos.top, right: pos.right }}
          >
            <div className="model-pop-head">
              <div className="model-pop-title">
                <Ico name="assistente" size={16} className="model-emblem" />
                Claude
              </div>
              <div className="model-pop-sub">{version}</div>
            </div>
            <input
              className="model-search"
              placeholder="Pesquisar modelos"
              aria-label="Pesquisar modelos"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
            <div className="model-list" role="radiogroup" aria-label="Modelos">
              {shown.map((m) => (
                <button
                  key={m.id}
                  role="radio"
                  aria-checked={m.id === model}
                  className={`model-item ${m.id === model ? "picked" : ""}`}
                  onClick={() => onModel(m.id)}
                >
                  <span className="model-radio" aria-hidden>
                    {m.id === model ? "✓" : ""}
                  </span>
                  {modelIcon(m.id) && <Ico name={modelIcon(m.id)!} size={16} className="model-emblem" />}
                  <span className="model-name">Claude {m.name}</span>
                  {m.id === DEFAULT_MODEL && <span className="model-tag">predefinido</span>}
                </button>
              ))}
              {shown.length === 0 && <p className="muted small model-empty">Nenhum modelo encontrado.</p>}
            </div>
            <div className="model-effort">
              <span className="muted small">Esforço</span>
              {effortIcon(effort) && <Ico name={effortIcon(effort)!} size={16} className="model-emblem" />}
              <select
                className="effort-select"
                aria-label="Esforço"
                value={effort}
                onChange={(e) => onEffort(e.target.value)}
              >
                {EFFORTS.map((lv) => (
                  <option key={lv.id} value={lv.id}>
                    {lv.name}
                  </option>
                ))}
              </select>
            </div>
          </div>,
          document.body,
        )}
    </>
  );
}
