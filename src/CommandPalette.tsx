import { useEffect, useMemo, useRef, useState, type KeyboardEvent } from "react";
import { COMMAND_GROUPS, type Command, type CommandGroup, type CommandId } from "./commands";
import { DesignIcon } from "./DesignIcon";

// Tira acento e caixa para a busca: "saudacao" acha "Saudação".
function semAcento(s: string): string {
  return s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
}

/** Filtra os comandos pelo texto digitado e descarta grupos vazios. */
export function filtrarComandos(groups: CommandGroup[], busca: string): CommandGroup[] {
  const q = semAcento(busca.trim());
  if (!q) return groups;
  return groups
    .map((g) => ({ group: g.group, items: g.items.filter((c) => semAcento(c.label).includes(q)) }))
    .filter((g) => g.items.length > 0);
}

/** Mostra o atalho com os símbolos do Mac: Cmd+Shift+P vira ⌘⇧P. */
function rotuloAtalho(s: string): string {
  return s.replace("Cmd+Shift+", "⌘⇧").replace("Cmd+", "⌘");
}

/** Lista de comandos (Cmd+Shift+P): busca no topo, grupos, teclado. Tela 08 do design v1. */
export function CommandPalette({
  onRun,
  onClose,
}: {
  onRun: (id: CommandId) => void;
  onClose: () => void;
}) {
  const [busca, setBusca] = useState("");
  const [sel, setSel] = useState(0);
  const listRef = useRef<HTMLDivElement | null>(null);
  const groups = useMemo(() => filtrarComandos(COMMAND_GROUPS, busca), [busca]);
  const plano: Command[] = useMemo(() => groups.flatMap((g) => g.items), [groups]);

  // Volta para o primeiro resultado sempre que a busca muda.
  useEffect(() => setSel(0), [busca]);

  // Mantém o item selecionado visível ao navegar com as setas.
  useEffect(() => {
    listRef.current?.querySelector('[aria-selected="true"]')?.scrollIntoView({ block: "nearest" });
  }, [sel]);

  const onKey = (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.key === "Escape") {
      e.preventDefault();
      onClose();
    } else if (e.key === "ArrowDown") {
      e.preventDefault();
      setSel((i) => Math.min(i + 1, plano.length - 1));
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setSel((i) => Math.max(i - 1, 0));
    } else if (e.key === "Enter") {
      e.preventDefault();
      const c = plano[sel];
      if (c) onRun(c.id);
    }
  };

  return (
    <div className="scrim palette-scrim" onPointerDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="modal palette" role="dialog" aria-label="Lista de comandos" onKeyDown={onKey}>
        <div className="palette-search">
          <DesignIcon name="buscar" size={16} className="palette-search-icon" />
          <input
            autoFocus
            value={busca}
            onChange={(e) => setBusca(e.target.value)}
            placeholder="Digite um comando…"
            aria-label="Buscar comando"
            spellCheck={false}
          />
        </div>

        <div className="palette-list" role="listbox" aria-label="Comandos" ref={listRef}>
          {groups.map((g) => (
            <div key={g.group} className="palette-group" role="group" aria-label={g.group}>
              <div className="section-title palette-group-title">{g.group}</div>
              {g.items.map((c) => {
                const i = plano.indexOf(c);
                const ativo = i === sel;
                return (
                  <button
                    key={c.id}
                    type="button"
                    role="option"
                    aria-selected={ativo}
                    className={`palette-item${ativo ? " active" : ""}`}
                    onMouseEnter={() => setSel(i)}
                    onClick={() => onRun(c.id)}
                  >
                    <span>{c.label}</span>
                    {c.shortcut && <kbd>{rotuloAtalho(c.shortcut)}</kbd>}
                  </button>
                );
              })}
            </div>
          ))}
          {plano.length === 0 && <p className="palette-empty">Nenhum comando com “{busca}”.</p>}
        </div>

        <div className="palette-foot">↑↓ navegar · Enter executar · Esc fechar</div>
      </div>
    </div>
  );
}
