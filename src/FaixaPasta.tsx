import { useLayoutEffect, useRef, useState } from "react";
import { Icon } from "./Icons";
import { Chip, Dica } from "./ui";

/** Menos que isto de letras antes do "…" não diz nada: o texto sai e fica só o ícone com a dica. */
const LETRAS_MIN = 6;
const VAO = 8;
/** Largura da branch só com o ícone e o que a etiqueta ocupa além do texto (respiro, ícone e vão). */
const BRANCH_ICONE = 28;
const BRANCH_SOBRA = 46;

type Props = {
  /** Caminho inteiro da pasta aberta (vai na dica) ou null sem pasta. */
  root: string | null;
  nome: string;
  branch: string | null;
};

type Medidas = { nomeMin: number; branchMin: number; comBranch: "texto" | "icone"; comNome: boolean };

/**
 * Nome da pasta e branch na faixa do topo. Ocupam o espaço que sobra: quando falta, a branch vira
 * ícone (o nome inteiro está no painel Git) e, se nem o nome couber com 6 letras, sai o texto.
 */
export function FaixaPasta({ root, nome, branch }: Props) {
  const caixa = useRef<HTMLDivElement>(null);
  const [m, setM] = useState<Medidas>({ nomeMin: 0, branchMin: 0, comBranch: "texto", comNome: true });
  const texto = root ? nome : "Nenhuma pasta aberta";

  useLayoutEffect(() => {
    const el = caixa.current;
    if (!el) return;
    const medir = () => {
      const pincel = document.createElement("canvas").getContext("2d");
      if (!pincel) return;
      pincel.font = getComputedStyle(el).font;
      // Largura do texto inteiro, ou das primeiras letras com reticências, se ele for mais longo.
      const minimo = (t: string) =>
        Math.ceil(pincel.measureText(t.length <= LETRAS_MIN ? t : `${t.slice(0, LETRAS_MIN)}…`).width) + 2;
      const livre = el.clientWidth;
      const nomeMin = minimo(texto);
      const branchMin = branch ? minimo(branch) + BRANCH_SOBRA : 0;
      const comBranch = !branch || livre >= nomeMin + VAO + branchMin ? "texto" : "icone";
      const resto = livre - (branch && comBranch === "icone" ? BRANCH_ICONE + VAO : 0);
      setM({ nomeMin, branchMin, comBranch, comNome: resto >= nomeMin });
    };
    medir();
    const observador = new ResizeObserver(medir);
    observador.observe(el);
    document.fonts?.ready.then(medir);
    return () => observador.disconnect();
  }, [texto, branch]);

  return (
    <div className="topbar-pasta" ref={caixa}>
      {m.comNome && (
        <div className="root-name" style={{ minWidth: m.nomeMin }}>
          {root ? (
            <Dica texto={root} bloco>
              <span className="ui-corte">{nome}</span>
            </Dica>
          ) : (
            <span className="muted ui-corte">{texto}</span>
          )}
        </div>
      )}
      {root && branch && (
        <div
          className={m.comBranch === "texto" ? "root-branch" : "root-branch root-branch-fixa"}
          style={m.comBranch === "texto" ? { minWidth: m.branchMin } : undefined}
        >
          {m.comBranch === "texto" ? (
            <Chip texto={branch} icone={<Icon name="graph" />} />
          ) : (
            <Dica texto={`Branch: ${branch}`}>
              <span className="root-branch-icone" tabIndex={0} role="img" aria-label={`Branch ${branch}`}>
                <Icon name="graph" />
              </span>
            </Dica>
          )}
        </div>
      )}
    </div>
  );
}
