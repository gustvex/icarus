import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { invoke } from "@tauri-apps/api/core";
import { DEFAULT_MODEL, EFFORTS, MODELS, effortName, modelName } from "./claudeOptions";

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
        <span>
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
              <div className="model-pop-title">Claude</div>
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
                  <span className="model-name">Claude {m.name}</span>
                  {m.id === DEFAULT_MODEL && <span className="model-tag">predefinido</span>}
                </button>
              ))}
              {shown.length === 0 && <p className="muted small model-empty">Nenhum modelo encontrado.</p>}
            </div>
            <div className="model-effort">
              <span className="muted small">Esforço</span>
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
