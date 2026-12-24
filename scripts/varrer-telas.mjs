// Abre cada tela do Icarus com backend simulado (dados de exemplo, bem longos), captura em 1440x900,
// 1100x700 e 900x560 e lista os elementos com scrollWidth > clientWidth ou scrollHeight > clientHeight,
// o que sai da janela e as medidas de alinhamento (topo das colunas, "Abrir pasta", controles do Grafo).
//
// Uso:  npm run build && node scripts/varrer-telas.mjs [pasta-das-capturas]
// Precisa do Google Chrome já instalado; não instala nada.
import { spawn } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const RAIZ = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const SAIDA = resolve(process.argv[2] ?? join(tmpdir(), "icarus-capturas"));
const PORTA_APP = 4178;
const PORTA_CDP = 9333;
const CHROME = process.env.CHROME ?? "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
const TAMANHOS = [
  [1440, 900],
  [1100, 700],
  [900, 560],
];
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// ---------- backend simulado (roda dentro da página) ----------
function instalarSimulacao() {
  const raiz = "/Exemplo/projeto-de-demonstracao-com-um-nome-de-pasta-bem-comprido";
  const longa = "feat/autenticacao-com-provedores-externos-e-renovacao-automatica-de-sessao";
  const h = (n) => n.toString(16).padStart(40, "0").replace(/^0{8}/, "a1b2c3d4");
  const quando = "2026-01-15T10:05:00-03:00";
  const linha = (n, pais, refs, assunto) =>
    [h(n), pais.map(h).join(" "), refs, "Pessoa de Exemplo com Sobrenome Comprido", quando, assunto].join("\x1f");
  const raw = [
    linha(1, [2, 6], "HEAD -> main, origin/main, tag: v2.0.0-candidata-para-revisao", "Merge pull request #12 from exemplo/feat/relatorios-exportaveis"),
    linha(6, [2], "origin/feat/relatorios-exportaveis, feat/relatorios-exportaveis", "Gera relatórios exportáveis em CSV e PDF com os filtros que a pessoa escolheu na tela"),
    linha(3, [2], `origin/${longa}, ${longa}`, "Renova a sessão sozinha quando o token está perto de expirar, sem perder o que foi digitado"),
    linha(4, [3], "", "Acrescenta o provedor externo e os testes de retorno com erro"),
    linha(5, [2], "origin/fix/porta-por-ambiente, fix/porta-por-ambiente", "Lê a porta pela variável PORT"),
    linha(2, [7], "", "Documenta requisitos, instalação passo a passo e um exemplo de teste para quem chega agora"),
    linha(7, [8], "", "Adiciona rota /health"),
    linha(8, [], "tag: v1.0.0", "Primeiro commit"),
  ].join("\n");
  const pr = (number, title, headRefName, state, isDraft) => ({
    number, title, headRefName, baseRefName: "main", state, isDraft,
    author: { login: "pessoa-de-exemplo-com-login-comprido" }, url: `https://example.com/pr/${number}`,
  });
  const prs = [
    pr(14, "Renovação automática de sessão e entrada por provedores externos, com testes de erro", longa, "OPEN", false),
    pr(13, "Lê a porta pela variável PORT", "fix/porta-por-ambiente", "OPEN", true),
    pr(12, "Relatórios exportáveis em CSV e PDF", "feat/relatorios-exportaveis", "MERGED", false),
  ];
  const arquivos = [
    "src/componentes/autenticacao/provedores-externos/FormularioDeEntradaComProvedor.tsx",
    "src/servicos/renovacao-automatica-de-sessao.ts",
    "package.json",
  ];
  const worktrees = [
    { path: raiz, name: "projeto-de-demonstracao", branch: "main", head: "a1b2c3d", detached: false, bare: false, locked: false, prunable: false, is_current: true, changes: 2, ahead_of_main: 0, terminals: ["1"] },
    { path: `${raiz}-wt-1`, name: "wt-feat-autenticacao-com-provedores-externos", branch: longa, head: "b2c3d4e", detached: false, bare: false, locked: false, prunable: false, is_current: false, changes: 12, ahead_of_main: 2, terminals: ["2", "3"] },
    { path: `${raiz}-wt-2`, name: "wt-fix-porta", branch: "fix/porta-por-ambiente", head: "c3d4e5f", detached: false, bare: false, locked: true, prunable: false, is_current: false, changes: 0, ahead_of_main: 1, terminals: [] },
  ];
  const status = [`## ${longa}...origin/${longa} [ahead 2]`, ` M ${arquivos[0]}`, `A  ${arquivos[1]}`, "?? notas-de-reuniao-sobre-o-fluxo-de-entrada.md", " D antigo.js"].join("\n");
  const diff = `diff --git a/${arquivos[0]} b/${arquivos[0]}\n--- a/${arquivos[0]}\n+++ b/${arquivos[0]}\n@@ -1,3 +1,4 @@\n import React from "react";\n-const antigo = true;\n+const novoValorComUmNomeBemExplicativoParaVerComoALinhaSeComporta = "entrada por provedor externo";\n+export default novoValorComUmNomeBemExplicativoParaVerComoALinhaSeComporta;\n`;
  const usoEm = (dias) => Math.floor(Date.now() / 1000) + dias * 86400;
  const respostas = {
    startup_folder: raiz,
    open_workspace: raiz,
    "plugin:dialog|open": raiz,
    git_graph: raw,
    github_prs: JSON.stringify(prs),
    github_pr_detail: JSON.stringify({ ...prs[0], body: "Descrição de exemplo do PR.", additions: 240, deletions: 31, files: arquivos.map((path) => ({ path, additions: 80, deletions: 10 })), commits: [], reviews: [], statusCheckRollup: [] }),
    git_commit_files: arquivos.map((a, i) => `${"MAD"[i]}\t${a}`).join("\n"),
    git_worktrees: worktrees,
    git_status: status,
    git_diff: diff,
    git_log: "a1b2c3d (HEAD -> main) Merge pull request #12",
    git_branches: `* main\n  ${longa}\n  remotes/origin/main`,
    git_branch_info: [
      { name: "main", remote: false, current: true, tip: "a1b2c3d", ahead: 0, behind: 0 },
      { name: longa, remote: false, current: false, tip: "b2c3d4e", ahead: 2, behind: 1 },
      { name: `origin/${longa}`, remote: true, current: false, tip: "b2c3d4e", ahead: 2, behind: 1 },
    ],
    git_branch_diffs: arquivos.map((path) => ({ branch: longa, path, added: 120, removed: 14 })),
    claude_version: "2.1.0 (Claude Code)",
    claude_usage: JSON.stringify({ five_hour: { used_percentage: 38, resets_at: usoEm(0.1) }, seven_day: { used_percentage: 71, resets_at: usoEm(3) }, updated_at: usoEm(0) }),
    claude_usage_history: JSON.stringify([0, 1, 2, 3, 4, 5].map((i) => ({ at: usoEm(i - 6), five_hour: 10 + i * 9, seven_day: 20 + i * 8 }))),
    list_dir: [
      { name: "componentes-de-interface-compartilhados-entre-as-telas", path: `${raiz}/componentes`, is_dir: true },
      { name: "FormularioDeEntradaComProvedorExternoERenovacaoDeSessao.tsx", path: `${raiz}/Formulario.tsx`, is_dir: false },
      { name: "server.js", path: `${raiz}/server.js`, is_dir: false },
      { name: "package.json", path: `${raiz}/package.json`, is_dir: false },
      { name: "README.md", path: `${raiz}/README.md`, is_dir: false },
    ],
    read_file: 'const http = require("http");\n\nconst porta = process.env.PORT || 3000;\nhttp.createServer((req, res) => res.end("ok")).listen(porta);\n',
  };
  localStorage.clear();
  // Cenários pela URL: ?cenario=sem-git (pasta sem repositório) e ?cenario=vazio (boas-vindas).
  const cenario = new URLSearchParams(location.search).get("cenario");
  if (cenario === "vazio") respostas.startup_folder = null;
  const semGit = (cmd) => cenario === "sem-git" && /^(git_|github_)/.test(cmd);
  window.__TAURI_EVENT_PLUGIN_INTERNALS__ = { unregisterListener: () => {} };
  window.__TAURI_INTERNALS__ = {
    metadata: { currentWindow: { label: "main" }, currentWebview: { label: "main" } },
    transformCallback: () => 1,
    unregisterCallback: () => {},
    invoke: async (cmd) => {
      if (semGit(cmd)) throw "fatal: not a git repository (or any of the parent directories): .git";
      return cmd in respostas ? respostas[cmd] : cmd.startsWith("plugin:event") ? 1 : null;
    },
  };
}

// ---------- varredura (roda dentro da página) ----------
function varrer() {
  const nome = (e) => {
    const classes = typeof e.className === "string" ? e.className.trim().split(/\s+/).slice(0, 3).join(".") : "";
    return `${e.tagName.toLowerCase()}${classes ? "." + classes : ""}`;
  };
  const achados = [];
  const vistos = new Set();
  const anotar = (tipo, e, extra = "") => {
    const chave = `${tipo}|${nome(e)}`;
    if (vistos.has(chave)) return;
    vistos.add(chave);
    achados.push(`${tipo}  ${nome(e)}  ${extra}${(e.textContent ?? "").trim().slice(0, 60)}`);
  };
  for (const e of document.querySelectorAll("body *")) {
    if (e.closest(".cm-editor, .xterm, .ui-seg-reguas, .ui-so-leitor, svg")) continue;
    if (e.clientWidth === 0 || e.clientHeight === 0 || getComputedStyle(e).visibility === "hidden") continue;
    const w = e.scrollWidth - e.clientWidth;
    const a = e.scrollHeight - e.clientHeight;
    if (w <= 1 && a <= 1) continue;
    const s = getComputedStyle(e);
    const rola = (w > 1 && /auto|scroll/.test(s.overflowX)) || (a > 1 && /auto|scroll/.test(s.overflowY));
    const reticencias = s.textOverflow === "ellipsis" && w > 0; // 1 px já desenha as reticências
    const corta = reticencias || (w > 1 && /hidden|clip/.test(s.overflowX)) || (a > 1 && /hidden|clip/.test(s.overflowY));
    const medida = `(+${Math.max(0, w)}x +${Math.max(0, a)}y) `;
    if (corta) anotar(e.closest(".ui-dica-ancora") ? "CORTE com Dica" : "CORTE SEM DICA", e, medida);
    else if (rola) anotar("rolagem", e, medida);
    else if (w > 1) anotar("vaza de lado", e, `${medida}em ${e.parentElement?.className} `);
  }
  // Rótulos da interface em mais de uma linha.
  for (const e of document.querySelectorAll("button, [role=tab], .ui-chip, .pane-title, .section-title, .statusbar, h1, h2")) {
    if (e.clientWidth === 0 || e.closest(".ui-seg-reguas, .ui-item, .theme-card, .wt-card")) continue;
    const andar = document.createTreeWalker(e, NodeFilter.SHOW_TEXT);
    for (let n = andar.nextNode(); n; n = andar.nextNode()) {
      if (!n.textContent.trim() || n.parentElement.closest(".ui-so-leitor")) continue;
      const faixa = document.createRange();
      faixa.selectNodeContents(n);
      const topos = new Set([...faixa.getClientRects()].map((r) => Math.round(r.top)));
      if (topos.size > 1) anotar("QUEBRA DE LINHA", e);
    }
  }
  // Nada pode sair pela direita da janela (fora de áreas com rolagem própria).
  for (const e of document.querySelectorAll(".app *")) {
    const r = e.getBoundingClientRect();
    if (!r.width || r.right <= innerWidth + 1 || e.closest(".cm-editor, .xterm, svg, .ui-so-leitor")) continue;
    let p = e.parentElement;
    while (p && !/auto|scroll|hidden|clip/.test(getComputedStyle(p).overflowX)) p = p.parentElement;
    if (!p || p.getBoundingClientRect().right > innerWidth + 1) anotar("FORA DA JANELA", e);
  }
  // Medidas de alinhamento, em px.
  const caixa = (sel, texto) => {
    const e = [...document.querySelectorAll(sel)].find((x) => x.getClientRects().length && (!texto || x.textContent.trim() === texto));
    if (!e) return null;
    const r = e.getBoundingClientRect();
    return `x${Math.round(r.left)} cy${Math.round(r.top + r.height / 2)} ${Math.round(r.width)}x${Math.round(r.height)}`;
  };
  // Centro vertical de cada item da faixa e dos três cabeçalhos: dentro de cada linha, no máximo 1 px.
  const linhaDe = (rotulo, itens) => {
    const vistos = [];
    for (const [n, sel] of itens) {
      const e = [...document.querySelectorAll(sel)].find((x) => x.getClientRects().length);
      if (!e) continue;
      const r = e.getBoundingClientRect();
      vistos.push([n, r.top + r.height / 2]);
    }
    if (!vistos.length) return;
    const ys = vistos.map((v) => v[1]);
    const dif = Math.max(...ys) - Math.min(...ys);
    achados.push(`eixo  ${rotulo}  dif=${dif.toFixed(1)}  ${vistos.map(([n, y]) => `${n}=${y.toFixed(1)}`).join(" ")}`);
  };
  linhaDe("faixa", [
    ["logo", ".topbar .icarus-mark"], ["Icarus", ".topbar .brand"], ["abrirPasta", ".topbar-inicio .ui-botao"],
    ["pasta", ".root-name"], ["branch", ".root-branch .ui-chip, .root-branch-icone"], ["menu", ".view-switch [role=tablist]"],
  ]);
  linhaDe("cabecalhos", [
    ["arquivosTitulo", ".sidebar-top .pane-title"], ["recolherEsq", ".sidebar-top button"],
    ["abasArquivo", ".view:not(.hidden) .abas-trilho"], ["abasTerminal", ".view:not(.hidden) .term-bar [role=tablist]"],
    ["grafo", ".view:not(.hidden) .graph-head [role=tablist]"],
    ["menuDireita", ".panel-top [role=tablist]"], ["recolherDir", ".panel-top button[aria-expanded]"],
  ]);
  const naFaixa = [...document.querySelectorAll(".topbar .icarus-mark, .brand, .topbar-inicio .ui-botao, .root-name, .root-branch, .view-switch [role=tablist]")]
    .filter((e) => e.getClientRects().length && !e.matches(".brand"))
    .map((e) => e.getBoundingClientRect())
    .sort((a, b) => a.left - b.left);
  const marca = document.querySelector(".brand")?.getBoundingClientRect();
  if (marca && naFaixa.length > 1) {
    const vaos = naFaixa.slice(1).map((r, i) => r.left - (i === 0 ? marca.right : naFaixa[i].right));
    const rotulos = [...document.querySelectorAll(".root-name .ui-corte, .root-branch .ui-corte")].map((e) => `${e.textContent.slice(0, 8)}=${e.clientWidth}px`);
    achados.push(`faixa  vaoMin=${Math.min(...vaos).toFixed(1)}  ${rotulos.join(" ")}  abas=${[...document.querySelectorAll(".view-switch [role=tablist] [role=tab]")].map((e) => e.textContent.trim()).join("|")}`);
  }
  // Etiqueta do grafo colada ou passando do quadro (o corte do quadro não aparece como texto cortado).
  for (const quadro of document.querySelectorAll(".graph-stage")) {
    const q = quadro.getBoundingClientRect();
    for (const e of quadro.querySelectorAll(".bg-pill, .ref, .bg-label .ui-corte")) {
      const r = e.getBoundingClientRect();
      if (!r.width || r.bottom < q.top || r.top > q.bottom) continue;
      const esq = r.left - q.left, dir = q.right - r.right;
      if (esq < 10 || dir < 10) achados.push(`ETIQUETA FORA DO QUADRO  ${e.textContent.trim().slice(0, 30)}  folga esq=${esq.toFixed(0)} dir=${dir.toFixed(0)}`);
    }
    for (const p of quadro.querySelectorAll(".bg-pill-num, .bg-pill-state")) {
      const r = p.getBoundingClientRect(), pai = p.closest(".bg-pill").getBoundingClientRect();
      if (r.width && (r.right > pai.right - 2 || r.left < pai.left + 2 || pai.right > q.right - 8)) achados.push(`ESTADO DO PR CORTADO  ${p.textContent}  dentroDaPilula=${(pai.right - r.right).toFixed(0)} doQuadro=${(q.right - pai.right).toFixed(0)}`);
    }
  }
  // Bordas visíveis que sobraram (o visual novo usa sombra, não linha).
  for (const e of document.querySelectorAll("body *")) {
    if (!e.getClientRects().length || e.closest(".cm-editor, .xterm")) continue;
    const c = getComputedStyle(e);
    const lados = ["Top", "Right", "Bottom", "Left"].filter((l) => parseFloat(c[`border${l}Width`]) > 0 && c[`border${l}Style`] !== "none" && !/, 0\)$|transparent/.test(c[`border${l}Color`]));
    if (lados.length) achados.push(`borda  ${e.tagName.toLowerCase()}.${[...e.classList].join(".")}  ${lados.join("+")}`);
  }
  const medidas = {
    colunas: document.querySelector(".workspace:not(.hidden)")?.style.gridTemplateColumns,
    topoEsquerda: caixa(".sidebar-top button"),
    topoDireita: caixa(".panel-top button[aria-expanded]"),
    seletorGrafo: caixa(".graph-head [role=tablist]"),
    telaCheia: caixa(".graph-head button", "Tela cheia"),
  };
  for (const [chave, v] of Object.entries(medidas)) if (v) achados.push(`medida  ${chave}  ${v}`);
  const botao = [...document.querySelectorAll(".topbar button")].find((b) => b.textContent.trim() === "Abrir pasta");
  if (botao) {
    const faixa = document.createRange();
    faixa.selectNodeContents(botao);
    const t = faixa.getBoundingClientRect();
    const b = botao.getBoundingClientRect();
    achados.push(`medida  abrirPasta  folgas e${(t.left - b.left).toFixed(1)} d${(b.right - t.right).toFixed(1)} c${(t.top - b.top).toFixed(1)} b${(b.bottom - t.bottom).toFixed(1)}`);
  }
  return achados;
}

// ---------- roteiro ----------
const preview = spawn("npx", ["vite", "preview", "--port", String(PORTA_APP), "--strictPort"], { cwd: RAIZ, stdio: "ignore" });
const perfil = mkdtempSync(join(tmpdir(), "icarus-chrome-"));
const chrome = spawn(CHROME, ["--headless=new", `--remote-debugging-port=${PORTA_CDP}`, `--user-data-dir=${perfil}`, "--hide-scrollbars", "about:blank"], { stdio: "ignore" });
const encerrar = () => {
  preview.kill();
  chrome.kill();
  setTimeout(() => rmSync(perfil, { recursive: true, force: true }), 300);
};

try {
  let pagina;
  for (let i = 0; i < 50 && !pagina; i++) {
    await sleep(200);
    try {
      const alvos = await (await fetch(`http://127.0.0.1:${PORTA_CDP}/json/list`)).json();
      pagina = alvos.find((t) => t.type === "page");
      await fetch(`http://localhost:${PORTA_APP}/`);
    } catch {
      pagina = undefined;
    }
  }
  if (!pagina) throw new Error("Chrome ou vite preview não subiu");
  const ws = new WebSocket(pagina.webSocketDebuggerUrl);
  await new Promise((r) => (ws.onopen = r));
  let id = 0;
  const espera = new Map();
  const erros = [];
  ws.onmessage = (ev) => {
    const m = JSON.parse(ev.data);
    if (m.method === "Runtime.exceptionThrown") erros.push(m.params.exceptionDetails.exception?.description?.slice(0, 200));
    if (espera.has(m.id)) {
      espera.get(m.id)(m);
      espera.delete(m.id);
    }
  };
  const enviar = (method, params = {}) =>
    new Promise((res) => {
      const i = ++id;
      espera.set(i, res);
      ws.send(JSON.stringify({ id: i, method, params }));
    });
  const rodar = async (expression) => {
    const r = await enviar("Runtime.evaluate", { expression, awaitPromise: true, returnByValue: true });
    if (r.result?.exceptionDetails) throw new Error(JSON.stringify(r.result.exceptionDetails).slice(0, 300));
    return r.result?.result?.value;
  };
  await enviar("Runtime.enable");
  await enviar("Page.enable");
  await enviar("Page.addScriptToEvaluateOnNewDocument", { source: `(${instalarSimulacao})()` });

  // Clica no primeiro elemento visível do seletor cujo texto, aria-label ou título casa.
  const clicar = async (seletor, texto) => {
    const ok = await rodar(`(() => {
      const re = new RegExp(${JSON.stringify(texto ?? "")});
      const el = [...document.querySelectorAll(${JSON.stringify(seletor)})].find(
        (e) => e.getClientRects().length && re.test(e.getAttribute("aria-label") || e.textContent.trim()));
      if (!el) return false;
      el.click();
      return true;
    })()`);
    if (!ok) erros.push(`não achei: ${seletor} ${texto ?? ""}`);
    await sleep(450);
  };
  const esc = async () => {
    for (const type of ["keyDown", "keyUp"]) await enviar("Input.dispatchKeyEvent", { type, key: "Escape", code: "Escape", windowsVirtualKeyCode: 27 });
    await sleep(350);
  };
  const aba = (texto) => clicar("[role=tab]", texto);
  // Arrasta uma divisória (0 = esquerda, 1 = direita) até a posição x, com o ponteiro de verdade.
  const arrastar = async (qual, x) => {
    const p = await rodar(`(() => { const r = document.querySelectorAll(".col-split")[${qual}].getBoundingClientRect(); return [r.left + r.width / 2, r.top + 200]; })()`);
    const mouse = (type, px, buttons) => enviar("Input.dispatchMouseEvent", { type, x: px, y: p[1], button: "left", buttons, clickCount: 1 });
    await mouse("mousePressed", p[0], 1);
    await mouse("mouseMoved", (p[0] + x) / 2, 1);
    await mouse("mouseMoved", x, 1);
    await mouse("mouseReleased", x, 0);
    await sleep(350);
  };
  let janela = 0;

  const telas = [
    ["editor", async () => {
      await aba("^Editor");
      for (const n of ["Formulario", "server", "README"]) await clicar(".tree-row", n);
    }],
    ["terminais", async () => aba("^Terminais")],
    ["grafo", async () => aba("^Grafo")],
    ["grafo-detalhe-commit", async () => { await aba("^Grafo"); await clicar(".bg-row"); }],
    ["grafo-detalhe-pr", async () => { await aba("^Grafo"); await clicar(".bg-pill", "#14"); }],
    ["grafo-tela-cheia", async () => { await aba("^Grafo"); await clicar("button", "^Tela cheia$"); }],
    ["worktrees", async () => { await aba("^Grafo"); await aba("^Worktrees"); }],
    ["git-status", async () => { await aba("^Git$"); await aba("^Status"); }],
    ["git-branches", async () => { await aba("^Git$"); await aba("^Branches"); }],
    ["git-historico", async () => { await aba("^Git$"); await aba("^Hist"); }],
    ["git-diff", async () => { await aba("^Git$"); await aba("^Diff"); }],
    ["claude", async () => aba("^Claude")],
    ["ajustes", async () => clicar("button", "^Ajustes$")],
    ["temas", async () => { await clicar("button", "^Ajustes$"); await clicar("button", "^Temas"); }],
    ["temas-fim", async () => {
      await clicar("button", "^Ajustes$");
      await clicar("button", "^Temas");
      await rodar(`document.querySelectorAll(".theme-list, .theme-detail").forEach((e) => (e.scrollTop = e.scrollHeight))`);
      await sleep(350);
    }],
    ["comandos", async () => clicar("button", "^Lista de comandos$")],
    ["comando-git-painel-recolhido", async () => {
      await clicar("button", "^Minimizar (o )?painel");
      await clicar("button", "^Lista de comandos$");
      await clicar("[role=option], .ui-item", "^Abrir painel Git");
    }],
    ["coluna-esquerda-maxima", async () => { await aba("^Grafo"); await arrastar(0, janela - 5); }],
    ["coluna-direita-maxima", async () => { await aba("^Grafo"); await arrastar(1, 5); }],
    // Menu mais largo ("Terminais · 12"): doze terminais abertos, para medir o que sobra à esquerda.
    ["doze-terminais", async () => {
      await aba("^Terminais");
      await rodar(`localStorage.setItem("minicode.termChoice", '{"model":"shell"}')`);
      await clicar("button", "Terminal simples");
      for (let i = 1; i < 12; i++) await clicar("button", "^Novo terminal$");
      await rodar(`localStorage.removeItem("minicode.termChoice")`);
    }],
    ["grafo-sem-git", async () => aba("^Grafo"), "sem-git"],
    ["worktrees-sem-git", async () => { await aba("^Grafo"); await aba("^Worktrees"); }, "sem-git"],
    ["boas-vindas", async () => {}, "vazio"],
    ["recolhidas-editor", async () => {
      await aba("^Editor");
      await clicar("button", "^Minimizar barra de arquivos$");
      await clicar("button", "^Minimizar (o )?painel");
    }],
    ["recolhidas-terminais", async () => {
      await aba("^Terminais");
      await clicar("button", "Terminal simples");
      await clicar("button", "^Minimizar barra de arquivos$");
      await clicar("button", "^Minimizar (o )?painel");
    }],
    ["barras-recolhidas", async () => {
      await aba("^Grafo");
      await clicar("button", "^Minimizar barra de arquivos$");
      await clicar("button", "^Minimizar (o )?painel");
    }],
  ];

  mkdirSync(SAIDA, { recursive: true });
  const relatorio = [];
  for (const [largura, altura] of TAMANHOS) {
    await enviar("Emulation.setDeviceMetricsOverride", { width: largura, height: altura, deviceScaleFactor: 1, mobile: false });
    janela = largura;
    for (const [nome, abrir, cenario] of telas) {
      erros.length = 0;
      await enviar("Page.navigate", { url: `http://localhost:${PORTA_APP}/${cenario ? `?cenario=${cenario}` : ""}` });
      await sleep(900);
      await abrir();
      await sleep(500);
      const foto = await enviar("Page.captureScreenshot", { format: "png" });
      writeFileSync(join(SAIDA, `${nome}-${largura}x${altura}.png`), Buffer.from(foto.result.data, "base64"));
      const achados = await rodar(`(${varrer})()`);
      relatorio.push(`\n## ${nome} ${largura}x${altura}`, ...achados, ...erros.map((e) => `ERRO  ${e}`));
      await esc();
    }
  }
  writeFileSync(join(SAIDA, "varredura.txt"), relatorio.join("\n") + "\n");
  console.log(relatorio.join("\n"));
  console.log(`\nCapturas e varredura.txt em ${SAIDA}`);
  ws.close();
} finally {
  encerrar();
}
