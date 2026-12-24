import { useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { UsageCard } from "./UsagePanel";
import { DesignIcon } from "./DesignIcon";
import { PainelIcon } from "./PainelIcone";
import { GitPainel } from "./GitPainel";
import { Botao, BotaoIcone, Campo, Dica, MenuSegmentado, type ItemMenu } from "./ui";

type ActiveFile = { path: string; name: string; content: string };

export type PanelTab = "git" | "claude";

const ABAS: ItemMenu<PanelTab>[] = [
  { id: "git", rotulo: "Git", icone: <DesignIcon name="git-branches" /> },
  { id: "claude", rotulo: "Claude", icone: <ClaudeIcon size={16} /> },
];

type Props = {
  root: string | null;
  version: number;
  activeFile: ActiveFile | null;
  onStatus: (msg: string) => void;
  tab: PanelTab;
  onTab: (tab: PanelTab) => void;
  /** Painel recolhido: fica uma faixa de 48 px com os ícones Git e Claude. */
  recolhido: boolean;
  onRecolher: () => void;
  /** Clique num ícone da faixa: abre o painel na aba escolhida. */
  onAbrirAba: (tab: PanelTab) => void;
};

/** Coluna da direita: Git e Claude. Pull requests ficam na aba Grafo. */
export function SidePanel({
  root,
  version,
  activeFile,
  onStatus,
  tab,
  onTab,
  recolhido,
  onRecolher,
  onAbrirAba,
}: Props) {
  // Botão de recolher/abrir no topo: mesmo ícone da barra de arquivos.
  const textoBotao = recolhido ? "Abrir painel Git e Claude" : "Minimizar painel Git e Claude";
  const botaoRecolher = (
    <BotaoIcone
      className="panel-toggle"
      rotulo={textoBotao}
      icone={<PainelIcon />}
      onClick={onRecolher}
      aria-expanded={!recolhido}
    />
  );

  if (recolhido) {
    return (
      <aside className="panel collapsed">
        <div className="panel-top">{botaoRecolher}</div>
        <div className="panel-rail">
          {ABAS.map((aba) => (
            <BotaoIcone
              key={aba.id}
              className="panel-rail-btn"
              rotulo={aba.rotulo}
              icone={aba.icone}
              ativo={tab === aba.id}
              onClick={() => onAbrirAba(aba.id)}
            />
          ))}
        </div>
      </aside>
    );
  }

  return (
    <aside className="panel">
      <div className="panel-top">
        {botaoRecolher}
        <MenuSegmentado rotulo="Painel" itens={ABAS} valor={tab} onMudar={onTab} esticar />
      </div>
      <div className="panel-body" role="tabpanel" aria-label={tab === "git" ? "Git" : "Claude"}>
        {!root && <p className="ui-nota">Abra uma pasta para usar este painel.</p>}
        {root && tab === "git" && <GitPainel root={root} version={version} onStatus={onStatus} />}
        {root && tab === "claude" && (
          <ClaudeView root={root} activeFile={activeFile} onStatus={onStatus} />
        )}
      </div>
    </aside>
  );
}

/** Marca do Claude para a faixa recolhida: estrela de quatro pontas no traço do conjunto. */
function ClaudeIcon({ size }: { size: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.8}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M12 3c.6 4.6 2.4 6.4 9 9-6.6 2.6-8.4 4.4-9 9-.6-4.6-2.4-6.4-9-9 6.6-2.6 8.4-4.4 9-9z" />
    </svg>
  );
}

const CLAUDE_HINT =
  "Sem API: o texto é copiado e você cola no terminal do Claude Code, que usa o seu plano.";

function ClaudeView({
  activeFile,
  onStatus,
}: {
  root: string;
  activeFile: ActiveFile | null;
  onStatus: (msg: string) => void;
}) {
  const [includeFile, setIncludeFile] = useState(true);
  const [includeDiff, setIncludeDiff] = useState(false);
  const [prompt, setPrompt] = useState("");
  const [busy, setBusy] = useState(false);

  const copyForTerminal = async () => {
    const question = prompt.trim();
    if (!question || busy) return;
    setBusy(true);
    try {
      // O contexto vai junto com a pergunta, pronto para colar no terminal do Claude Code.
      const parts: string[] = [];
      if (includeFile && activeFile) {
        parts.push(`Arquivo aberto: ${activeFile.path}\n\`\`\`\n${activeFile.content}\n\`\`\``);
      }
      if (includeDiff) {
        const diff = await invoke<string>("git_diff", { path: null });
        if (diff.trim()) {
          parts.push(`Diff atual (git):\n\`\`\`diff\n${diff.slice(0, 60000)}\n\`\`\``);
        }
      }
      const text = [...parts, question].join("\n\n");
      await navigator.clipboard.writeText(text);
      setPrompt("");
      onStatus("Copiado. Cole no terminal do Claude Code (Cmd+V).");
    } catch (e) {
      onStatus(String(e));
    } finally {
      setBusy(false);
    }
  };

  const temTexto = prompt.trim().length > 0;
  const arquivo = activeFile?.name;

  return (
    <div className="claude-vista">
      <UsageCard />
      <p className="ui-nota">{CLAUDE_HINT}</p>

      <div className="claude-opcoes">
        <label>
          <input
            type="checkbox"
            checked={includeFile}
            onChange={(e) => setIncludeFile(e.target.checked)}
          />
          <span className="claude-opcao-texto">
            Incluir arquivo aberto
            {arquivo && (
              <Dica texto={arquivo} soCortado focavel bloco>
                <span className="ui-corte ui-nota">{arquivo}</span>
              </Dica>
            )}
          </span>
        </label>
        <label>
          <input
            type="checkbox"
            checked={includeDiff}
            onChange={(e) => setIncludeDiff(e.target.checked)}
          />
          <span className="claude-opcao-texto">Incluir diff do Git</span>
        </label>
      </div>

      <Campo
        multilinha
        rows={4}
        rotulo="Pergunta para o Claude Code"
        rotuloOculto
        placeholder="Pergunta… (Cmd+Enter copia)"
        value={prompt}
        onChange={(e) => setPrompt(e.target.value)}
        onKeyDown={(e) => {
          if ((e.metaKey || e.ctrlKey) && e.key === "Enter") copyForTerminal();
        }}
      />
      <Botao
        variante="primario"
        bloco
        onClick={copyForTerminal}
        desativado={busy || !temTexto}
        dica={temTexto ? "Copia o texto para você colar no terminal" : "Escreva a pergunta primeiro"}
      >
        Copiar para o terminal
      </Botao>
    </div>
  );
}
