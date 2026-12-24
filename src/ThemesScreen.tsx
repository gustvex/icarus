import { useEffect, useReducer, useState } from "react";
import {
  TOKENS,
  contrastIssues,
  deleteCustom,
  exportThemeJson,
  findTheme,
  getActiveId,
  listThemes,
  makeCustom,
  parseThemeJson,
  saveCustom,
  setActive,
  setPreview,
  subscribeTheme,
  type Theme,
  type TokenKey,
} from "./themes";

const TEXT_GROUPS = ["Texto", "Estado", "Sintaxe"];
const HEX = /^#[0-9a-fA-F]{6}$/;

const fmtRatio = (n: number) => `${n.toFixed(2).replace(".", ",")}:1`;

/** Tela Temas: escolher (com prévia ao passar o mouse), editar cores, criar, importar e exportar. */
export function ThemesScreen({ onClose }: { onClose: () => void }) {
  const [, rerender] = useReducer((n: number) => n + 1, 0);
  const [selectedId, setSelectedId] = useState(getActiveId());
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [io, setIo] = useState("");
  const [ioMsg, setIoMsg] = useState<{ kind: "ok" | "erro"; text: string } | null>(null);

  useEffect(() => subscribeTheme(rerender), []);
  // Ao fechar a tela, a prévia some e volta o tema ativo.
  useEffect(() => () => setPreview(null), []);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const themes = listThemes();
  const activeId = getActiveId();
  const selected = findTheme(selectedId);
  const editable = !selected.builtin;
  const issues = contrastIssues(selected.colors);
  const groups = Array.from(new Set(TOKENS.map((t) => t.group)));

  const setDraft = (key: string, value: string | undefined) =>
    setDrafts((d) => {
      const next = { ...d };
      if (value === undefined) delete next[key];
      else next[key] = value;
      return next;
    });

  const pick = (t: Theme) => {
    setSelectedId(t.id);
    setActive(t.id);
    setConfirmDelete(false);
    setDrafts({});
  };

  const setToken = (key: TokenKey, hex: string) => {
    if (!editable || !HEX.test(hex)) return;
    saveCustom({ ...selected, colors: { ...selected.colors, [key]: hex.toLowerCase() } });
    if (getActiveId() !== selected.id) setActive(selected.id);
  };

  const duplicate = () => {
    const copy = makeCustom(`${selected.name} (cópia)`, selected.colors);
    saveCustom(copy);
    setActive(copy.id);
    setSelectedId(copy.id);
    setConfirmDelete(false);
    setDrafts({});
    setIoMsg(null);
  };

  const rename = (name: string) => {
    if (!editable || name.trim().length === 0) return;
    saveCustom({ ...selected, name: name.slice(0, 40) });
  };

  const remove = () => {
    if (!confirmDelete) {
      setConfirmDelete(true);
      return;
    }
    deleteCustom(selected.id);
    setSelectedId(getActiveId());
    setConfirmDelete(false);
    setDrafts({});
  };

  const exportIt = async () => {
    const text = exportThemeJson(selected);
    setIo(text);
    try {
      await navigator.clipboard.writeText(text);
      setIoMsg({ kind: "ok", text: "Tema copiado para a área de transferência." });
    } catch {
      setIoMsg({ kind: "ok", text: "Texto gerado no campo acima: copie manualmente." });
    }
  };

  const importIt = () => {
    const result = parseThemeJson(io);
    if (!result.ok) {
      setIoMsg({ kind: "erro", text: result.error });
      return;
    }
    const theme = makeCustom(result.name, result.colors);
    saveCustom(theme);
    setActive(theme.id);
    setSelectedId(theme.id);
    setDrafts({});
    setConfirmDelete(false);
    setIoMsg({ kind: "ok", text: `Tema "${result.name}" importado e aplicado.` });
  };

  return (
    <div className="scrim" onPointerDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="modal themes-screen glass" role="dialog" aria-modal="true" aria-labelledby="themes-title">
        <header className="themes-head">
          <div>
            <h2 id="themes-title">Temas</h2>
            <p className="muted small">Passe o mouse sobre um tema para ver antes. Clique para usar.</p>
          </div>
          <button onClick={onClose}>Fechar</button>
        </header>

        <div className="themes-body">
          <div className="theme-list">
            {themes.map((t) => (
              <button
                key={t.id}
                className={`theme-card ${t.id === activeId ? "picked" : ""}`}
                aria-pressed={t.id === activeId}
                onMouseEnter={() => setPreview(t)}
                onMouseLeave={() => setPreview(null)}
                onFocus={() => setPreview(t)}
                onBlur={() => setPreview(null)}
                onClick={() => pick(t)}
              >
                <span className="theme-swatch" style={{ background: t.colors.bg1, borderColor: t.colors.border }}>
                  <span style={{ color: t.colors.textStrong }}>Aa</span>
                  {[0, 1, 2, 3, 4, 5].map((i) => (
                    <i key={i} style={{ background: t.colors[`lane${i}` as TokenKey] }} />
                  ))}
                </span>
                <span className="theme-name">{t.name}</span>
                <span className="muted small">{t.builtin ? "Pronto" : "Seu tema"}</span>
              </button>
            ))}
          </div>

          <section className="theme-detail">
            <div className="theme-actions">
              <input
                aria-label="Nome do tema"
                value={selected.name}
                disabled={!editable}
                maxLength={40}
                onChange={(e) => rename(e.target.value)}
              />
              <button onClick={duplicate}>Duplicar</button>
              {editable && (
                <button className="danger" onClick={remove}>
                  {confirmDelete ? "Confirmar exclusão" : "Excluir"}
                </button>
              )}
            </div>

            {!editable && <p className="muted small">Tema pronto: duplique para editar as cores.</p>}

            {issues.length > 0 && (
              <div className="contrast-warn" role="status">
                <strong>Contraste abaixo de 4,5:1</strong>
                <ul>
                  {issues.map((i) => (
                    <li key={i.label}>
                      {i.label}: {fmtRatio(i.ratio)} sobre o {i.against}
                    </li>
                  ))}
                </ul>
              </div>
            )}

            <div className="token-table">
              {groups.map((group) => (
                <div key={group} className="token-group">
                  <div className="section-title">{group}</div>
                  {TOKENS.filter((t) => t.group === group).map((t) => {
                    const value = selected.colors[t.key];
                    const shown = drafts[t.key] ?? value;
                    const isText = TEXT_GROUPS.includes(t.group) || t.key === "termFg";
                    return (
                      <div className="token-row" key={t.key}>
                        {isText ? (
                          <span className="token-sample" style={{ background: selected.colors.bg1 }}>
                            <span style={{ color: value }}>Aa</span>
                          </span>
                        ) : (
                          <span className="token-chip" style={{ background: value }} />
                        )}
                        <span className="token-label">{t.label}</span>
                        <input
                          className="token-hex"
                          aria-label={`Hex de ${t.label}`}
                          value={shown}
                          disabled={!editable}
                          spellCheck={false}
                          onChange={(e) => {
                            const v = e.target.value;
                            if (HEX.test(v)) {
                              setToken(t.key, v);
                              setDraft(t.key, undefined);
                            } else {
                              setDraft(t.key, v);
                            }
                          }}
                          onBlur={() => setDraft(t.key, undefined)}
                        />
                        <input
                          type="color"
                          aria-label={`Cor de ${t.label}`}
                          value={value}
                          disabled={!editable}
                          onChange={(e) => setToken(t.key, e.target.value)}
                        />
                      </div>
                    );
                  })}
                </div>
              ))}
            </div>

            <div className="theme-io">
              <label className="small muted" htmlFor="theme-io-text">
                Exportar ou importar (JSON)
              </label>
              <textarea
                id="theme-io-text"
                value={io}
                rows={5}
                spellCheck={false}
                onChange={(e) => setIo(e.target.value)}
              />
              <div className="theme-actions">
                <button onClick={exportIt}>Exportar tema selecionado</button>
                <button onClick={importIt} disabled={io.trim().length === 0}>
                  Importar do texto
                </button>
              </div>
              {ioMsg && (
                <p className={ioMsg.kind === "erro" ? "error small" : "muted small"} role={ioMsg.kind === "erro" ? "alert" : "status"}>
                  {ioMsg.text}
                </p>
              )}
            </div>
          </section>
        </div>
      </div>
    </div>
  );
}
