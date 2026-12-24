import { Fragment, useEffect, useReducer, useState } from "react";
import {
  MIN_CONTRAST,
  TOKENS,
  contrastIssues,
  contrastRatio,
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
import { Botao, Campo, ItemLista, Lista, Modal } from "./ui";

const TEXT_GROUPS = ["Texto", "Estado", "Sintaxe"];
const HEX = /^#[0-9a-fA-F]{6}$/;

const fmtRatio = (n: number) => `${n.toFixed(2).replace(".", ",")}:1`;

/** Tela Temas: escolher (com prévia ao passar o mouse), editar cores, criar, importar e exportar. */
export function ThemesScreen({ onClose }: { onClose: () => void }) {
  const [, rerender] = useReducer((n: number) => n + 1, 0);
  const [selectedId, setSelectedId] = useState(getActiveId());
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [nameDraft, setNameDraft] = useState("");
  const [io, setIo] = useState("");
  const [ioMsg, setIoMsg] = useState<{ kind: "ok" | "erro"; text: string } | null>(null);

  useEffect(() => subscribeTheme(rerender), []);
  // Ao fechar a tela, a prévia some e volta o tema ativo.
  useEffect(() => () => setPreview(null), []);

  const themes = listThemes();
  const activeId = getActiveId();
  const selected = findTheme(selectedId);
  const editable = !selected.builtin;
  const issues = contrastIssues(selected.colors);
  const groups = Array.from(new Set(TOKENS.map((t) => t.group)));

  // O campo de nome acompanha o tema escolhido; só o botão Renomear grava a mudança.
  useEffect(() => setNameDraft(selected.name), [selected.id, selected.name]);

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
    saveCustom({ ...selected, name: name.trim().slice(0, 40) });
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

  // Importar cria um tema novo e deixa o tema atual como está.
  const importIt = () => {
    const result = parseThemeJson(io);
    if (!result.ok) {
      setIoMsg({ kind: "erro", text: result.error });
      return;
    }
    const usados = new Set(listThemes().map((t) => t.name));
    let nome = result.name;
    for (let n = 2; usados.has(nome); n++) nome = `${result.name} (${n})`;
    const theme = makeCustom(nome, result.colors);
    saveCustom(theme);
    setSelectedId(theme.id);
    setDrafts({});
    setConfirmDelete(false);
    setIoMsg({ kind: "ok", text: `Tema "${nome}" criado. O tema atual não mudou.` });
  };

  const prontos = themes.filter((t) => t.builtin);
  const seus = themes.filter((t) => !t.builtin);

  // A prévia segue o mouse e o foco do teclado; os eventos sobem do item da lista.
  const card = (t: Theme) => (
    <div
      key={t.id}
      className="theme-card"
      onMouseEnter={() => setPreview(t)}
      onMouseLeave={() => setPreview(null)}
      onFocus={() => setPreview(t)}
      onBlur={() => setPreview(null)}
    >
      <Lista>
        <ItemLista
          titulo={t.name}
          sub={t.builtin ? "Pronto" : "Seu tema"}
          selecionado={t.id === activeId}
          onClick={() => pick(t)}
          inicio={
            <span className="theme-swatch" style={{ background: t.colors.bg1, borderColor: t.colors.border }}>
              <span style={{ color: t.colors.textStrong }}>Aa</span>
              {[0, 1, 2, 3, 4, 5].map((i) => (
                <i key={i} style={{ background: t.colors[`lane${i}` as TokenKey] }} />
              ))}
            </span>
          }
        />
      </Lista>
    </div>
  );

  return (
    <Modal aberto titulo="Temas" largura="g" onFechar={onClose}>
      <p className="ui-nota">Passe o mouse sobre um tema para ver antes. Clique para usar.</p>
      <div className="themes-body">
        <div className="theme-list">
          <section className="theme-group">
            <div className="section-title">Prontos</div>
            {prontos.map(card)}
          </section>
          <section className="theme-group">
            <div className="section-title">Seus temas</div>
            {seus.length === 0 && <p className="ui-nota">Nenhum ainda. Duplique um pronto.</p>}
            {seus.map(card)}
          </section>
        </div>

        <section className="theme-detail">
          <div className="theme-actions">
            <Campo
              className="theme-nome"
              rotulo="Nome do tema"
              rotuloOculto
              value={nameDraft}
              disabled={!editable}
              maxLength={40}
              onChange={(e) => setNameDraft(e.target.value)}
              erro={editable && nameDraft.trim().length === 0 ? "Dê um nome ao tema." : undefined}
            />
            <Botao
              onClick={() => rename(nameDraft)}
              desativado={!editable || nameDraft.trim().length === 0 || nameDraft.trim() === selected.name}
            >
              Renomear
            </Botao>
            <Botao onClick={duplicate}>Duplicar</Botao>
            {editable && (
              <Botao variante="perigo" onClick={remove}>
                {confirmDelete ? "Confirmar exclusão" : "Excluir"}
              </Botao>
            )}
          </div>

          {!editable && <p className="ui-nota">Tema pronto: duplique para editar as cores.</p>}

          {issues.length > 0 && (
            <div className="contrast-warn" role="status">
              <strong>Contraste abaixo de 4,5:1</strong>
              <ul>
                {issues.map((i) => (
                  <li key={i.key}>
                    <span>
                      {i.label}: {fmtRatio(i.ratio)} sobre o {i.against}.
                    </span>
                    <span>
                      Sugestão: <code>{i.suggestion}</code>
                    </span>
                    <Botao tamanho="p" desativado={!editable} onClick={() => setToken(i.key, i.suggestion)}>
                      Aplicar sugestão
                    </Botao>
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
                  const invalid = drafts[t.key] !== undefined && !HEX.test(drafts[t.key]);
                  // Razão de contraste só nos tokens de sintaxe, contra o fundo do editor.
                  const ratio = t.group === "Sintaxe" ? contrastRatio(value, selected.colors.bg1) : null;
                  return (
                    <Fragment key={t.key}>
                      <div className="token-row">
                        {isText ? (
                          <span className="token-sample" style={{ background: selected.colors.bg1 }}>
                            <span style={{ color: value }}>Aa</span>
                          </span>
                        ) : (
                          <span className="token-chip" style={{ background: value }} />
                        )}
                        <span className="token-label">{t.label}</span>
                        <Campo
                          className="token-hex"
                          rotulo={`Hex de ${t.label}`}
                          rotuloOculto
                          aria-invalid={invalid}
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
                          className="token-cor"
                          aria-label={`Cor de ${t.label}`}
                          value={value}
                          disabled={!editable}
                          onChange={(e) => setToken(t.key, e.target.value)}
                        />
                        <span
                          className={`token-ratio${ratio === null ? "" : ratio >= MIN_CONTRAST ? " ok" : " low"}`}
                        >
                          {ratio === null ? "" : fmtRatio(ratio)}
                        </span>
                      </div>
                      {invalid && <p className="ui-nota ui-nota-erro token-error">Use o formato #rrggbb.</p>}
                    </Fragment>
                  );
                })}
              </div>
            ))}
          </div>

          <div className="theme-io">
            <Campo
              multilinha
              rotulo="Arquivo do tema (JSON)"
              value={io}
              rows={5}
              spellCheck={false}
              onChange={(e) => setIo(e.target.value)}
            />
            <div className="theme-actions">
              <Botao onClick={exportIt}>Exportar JSON</Botao>
              <Botao onClick={importIt} desativado={io.trim().length === 0}>
                Importar JSON
              </Botao>
            </div>
            <p className="ui-nota">Exportar gera o JSON com todas as cores.</p>
            <p className="ui-nota">Importar cria um tema novo, sem trocar o atual.</p>
            {ioMsg && (
              <p
                className={ioMsg.kind === "erro" ? "ui-nota ui-nota-erro" : "ui-nota"}
                role={ioMsg.kind === "erro" ? "alert" : "status"}
              >
                {ioMsg.text}
              </p>
            )}
          </div>
        </section>
      </div>
    </Modal>
  );
}
