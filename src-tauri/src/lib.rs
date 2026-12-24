use notify::{Event, RecommendedWatcher, RecursiveMode, Watcher};
use portable_pty::{native_pty_system, Child, CommandBuilder, MasterPty, PtySize};
use serde::Serialize;
use std::collections::HashMap;
use std::ffi::OsStr;
use std::fs;
use std::io::{ErrorKind, Read, Write};
use std::path::{Component, Path, PathBuf};
use std::process::Command;
use std::sync::Mutex;
use tauri::{AppHandle, Emitter, Manager, State};
#[cfg(target_os = "macos")]
use tauri::menu::{Menu, MenuEvent, MenuItem, MenuItemKind};

mod usage;

/// Pastas e arquivos que nunca aparecem na árvore nem disparam atualização.
const IGNORED: &[&str] = &[".git", "node_modules", "target", "dist", ".DS_Store"];
/// Limite para abrir um arquivo no editor (evita travar com arquivos enormes).
const MAX_FILE_BYTES: u64 = 2 * 1024 * 1024;
/// Respostas de `write_file` quando o disco não é mais o que foi lido; a interface as reconhece.
const CONFLITO_ALTERADO: &str = "conflito:alterado";
const CONFLITO_APAGADO: &str = "conflito:apagado";
#[cfg(target_os = "macos")]
const MENU_SAIR: &str = "sair";

#[derive(Default)]
pub struct AppState {
    root: Mutex<Option<PathBuf>>,
    watcher: Mutex<Option<RecommendedWatcher>>,
    terms: Mutex<HashMap<String, TermSession>>,
}

/// Um terminal real (PTY) rodando o Claude Code.
pub struct TermSession {
    master: Box<dyn MasterPty + Send>,
    writer: Box<dyn Write + Send>,
    child: Box<dyn Child + Send + Sync>,
    /// Pasta em que o terminal foi aberto (usada para ligar terminal e worktree).
    cwd: PathBuf,
}

#[derive(Serialize, Clone)]
struct TermData {
    id: String,
    data: Vec<u8>,
}

/// Fim de um terminal: `ok` é verdadeiro quando o processo saiu com código 0.
#[derive(Serialize, Clone)]
struct TermStatus {
    id: String,
    ok: bool,
}

#[derive(Serialize)]
pub struct Entry {
    name: String,
    path: String,
    is_dir: bool,
}

fn root_of(state: &AppState) -> Result<PathBuf, String> {
    state
        .root
        .lock()
        .map_err(|e| e.to_string())?
        .clone()
        .ok_or_else(|| "Nenhuma pasta aberta".to_string())
}

/// Garante que o caminho fica dentro da pasta aberta (funciona também para arquivos novos).
fn inside_root(root: &Path, p: &str) -> Result<PathBuf, String> {
    let candidate = PathBuf::from(p);
    let resolved = if candidate.exists() {
        candidate.canonicalize().map_err(|e| e.to_string())?
    } else {
        let parent = candidate.parent().ok_or("Caminho inválido")?;
        let name = candidate.file_name().ok_or("Caminho inválido")?;
        parent.canonicalize().map_err(|e| e.to_string())?.join(name)
    };
    if resolved.starts_with(root) {
        Ok(resolved)
    } else {
        Err("Caminho fora da pasta aberta".into())
    }
}

fn is_ignored(p: &Path) -> bool {
    p.components()
        .any(|c| IGNORED.iter().any(|i| c.as_os_str() == OsStr::new(*i)))
}

fn run_cmd(cmd: &mut Command) -> Result<String, String> {
    // Apps abertos pelo Finder têm um PATH curto; incluímos os locais comuns do Homebrew.
    let path = format!(
        "/opt/homebrew/bin:/usr/local/bin:{}",
        std::env::var("PATH").unwrap_or_default()
    );
    let out = cmd
        .env("PATH", path)
        .output()
        .map_err(|e| format!("Falha ao executar o comando: {e}"))?;
    if out.status.success() {
        Ok(String::from_utf8_lossy(&out.stdout).into_owned())
    } else {
        let err = String::from_utf8_lossy(&out.stderr).trim().to_string();
        Err(if err.is_empty() { "O comando falhou".into() } else { err })
    }
}

#[tauri::command]
fn open_workspace(path: String, app: AppHandle, state: State<AppState>) -> Result<String, String> {
    let root = PathBuf::from(&path)
        .canonicalize()
        .map_err(|e| e.to_string())?;
    if !root.is_dir() {
        return Err("Escolha uma pasta, não um arquivo".into());
    }
    *state.root.lock().map_err(|e| e.to_string())? = Some(root.clone());

    // Vigia a pasta: qualquer mudança (sua ou de um agente) avisa a interface.
    let handle = app.clone();
    let mut watcher = notify::recommended_watcher(move |res: notify::Result<Event>| {
        if let Ok(event) = res {
            let changed: Vec<String> = event
                .paths
                .iter()
                .filter(|p| !is_ignored(p))
                .map(|p| p.display().to_string())
                .collect();
            if !changed.is_empty() {
                let _ = handle.emit("fs-changed", changed);
            }
        }
    })
    .map_err(|e| e.to_string())?;
    watcher
        .watch(&root, RecursiveMode::Recursive)
        .map_err(|e| e.to_string())?;
    *state.watcher.lock().map_err(|e| e.to_string())? = Some(watcher);

    Ok(root.display().to_string())
}

/// Primeira pasta passada na linha de comando (ex.: `open -a Icarus --args <pasta>`).
#[tauri::command]
fn startup_folder() -> Option<String> {
    std::env::args().skip(1).find(|a| Path::new(a).is_dir())
}

#[tauri::command]
fn list_dir(path: String, state: State<AppState>) -> Result<Vec<Entry>, String> {
    let root = root_of(&state)?;
    let dir = inside_root(&root, &path)?;
    let mut entries: Vec<Entry> = fs::read_dir(&dir)
        .map_err(|e| e.to_string())?
        .filter_map(|e| e.ok())
        .filter(|e| !IGNORED.contains(&e.file_name().to_string_lossy().as_ref()))
        .map(|e| {
            let p = e.path();
            Entry {
                name: e.file_name().to_string_lossy().into_owned(),
                path: p.display().to_string(),
                is_dir: p.is_dir(),
            }
        })
        .collect();
    entries.sort_by(|a, b| {
        b.is_dir
            .cmp(&a.is_dir)
            .then(a.name.to_lowercase().cmp(&b.name.to_lowercase()))
    });
    Ok(entries)
}

#[tauri::command]
fn read_file(path: String, state: State<AppState>) -> Result<String, String> {
    let root = root_of(&state)?;
    let file = inside_root(&root, &path)?;
    let size = fs::metadata(&file).map_err(|e| e.to_string())?.len();
    if size > MAX_FILE_BYTES {
        return Err("Arquivo grande demais para o editor (limite de 2 MB)".into());
    }
    fs::read_to_string(&file).map_err(|_| "Este arquivo não é de texto".to_string())
}

/// Como `inside_root`, mas aceita que pastas do caminho tenham sido apagadas.
fn destino_de_gravacao(root: &Path, p: &str) -> Result<PathBuf, String> {
    let candidate = Path::new(p);
    // Atalho (symlink) sem destino: gravar nele criaria o arquivo onde ele aponta, talvez fora da pasta.
    let atalho = fs::symlink_metadata(candidate).is_ok_and(|m| m.file_type().is_symlink());
    if atalho && !candidate.exists() {
        return Err("O arquivo virou um atalho quebrado".into());
    }
    let base = candidate.ancestors().find(|a| a.exists()).ok_or("Caminho inválido")?;
    let resto = candidate.strip_prefix(base).map_err(|e| e.to_string())?;
    if !resto.components().all(|c| matches!(c, Component::Normal(_))) {
        return Err("Caminho inválido".into());
    }
    let mut destino = base.canonicalize().map_err(|e| e.to_string())?;
    if !resto.as_os_str().is_empty() {
        destino.push(resto);
    }
    if destino.starts_with(root) {
        Ok(destino)
    } else {
        Err("Caminho fora da pasta aberta".into())
    }
}

/// Grava só se o disco ainda é o que a interface viu: `expected` é o conteúdo visto, e sem ele
/// o arquivo não pode existir (só cria). Nenhuma gravação passa sem conferir.
fn gravar(root: &Path, p: &str, content: &str, expected: Option<&str>) -> Result<(), String> {
    let file = destino_de_gravacao(root, p)?;
    let Some(expected) = expected else {
        return criar(&file, content);
    };
    match fs::read(&file) {
        Ok(atual) if atual == expected.as_bytes() => fs::write(&file, content).map_err(|e| e.to_string()),
        // O disco já tem o que seria gravado (Cmd+S repetido): nada a perder.
        Ok(atual) if atual == content.as_bytes() => Ok(()),
        Ok(_) => Err(CONFLITO_ALTERADO.into()),
        Err(e) if matches!(e.kind(), ErrorKind::NotFound | ErrorKind::NotADirectory) => Err(CONFLITO_APAGADO.into()),
        Err(e) => Err(e.to_string()),
    }
}

/// Recria um arquivo apagado. `create_new` falha se ele voltou a existir, e aí é conflito.
fn criar(file: &Path, content: &str) -> Result<(), String> {
    if let Some(pasta) = file.parent() {
        fs::create_dir_all(pasta).map_err(|e| e.to_string())?;
    }
    match fs::OpenOptions::new().write(true).create_new(true).open(file) {
        Ok(mut novo) => novo.write_all(content.as_bytes()).map_err(|e| e.to_string()),
        Err(e) if e.kind() == ErrorKind::AlreadyExists => match fs::read(file) {
            Ok(atual) if atual == content.as_bytes() => Ok(()),
            Ok(_) => Err(CONFLITO_ALTERADO.into()),
            Err(e) => Err(e.to_string()),
        },
        Err(e) => Err(e.to_string()),
    }
}

#[tauri::command]
fn write_file(
    path: String,
    content: String,
    expected: Option<String>,
    state: State<AppState>,
) -> Result<(), String> {
    let root = root_of(&state)?;
    gravar(&root, &path, &content, expected.as_deref())
}

// ---------- Git (apenas leitura, comandos fixos) ----------

#[tauri::command]
fn git_status(state: State<AppState>) -> Result<String, String> {
    let root = root_of(&state)?;
    run_cmd(Command::new("git").arg("-C").arg(&root).args(["status", "--short", "--branch"]))
}

#[tauri::command]
fn git_branches(state: State<AppState>) -> Result<String, String> {
    let root = root_of(&state)?;
    run_cmd(Command::new("git").arg("-C").arg(&root).args(["branch", "--no-color", "-a"]))
}

#[tauri::command]
fn git_log(state: State<AppState>) -> Result<String, String> {
    let root = root_of(&state)?;
    run_cmd(Command::new("git")
        .arg("-C")
        .arg(&root)
        .args(["log", "--oneline", "--decorate", "--no-color", "-n", "30"]))
}

#[tauri::command]
fn git_diff(path: Option<String>, state: State<AppState>) -> Result<String, String> {
    let root = root_of(&state)?;
    let mut cmd = Command::new("git");
    cmd.arg("-C").arg(&root).args(["diff", "HEAD", "--no-color"]);
    if let Some(p) = path {
        let file = inside_root(&root, &p)?;
        cmd.arg("--").arg(file);
    }
    run_cmd(&mut cmd)
}

/// Histórico de todas as branches, em ordem topológica, para desenhar o grafo.
#[tauri::command]
fn git_graph(state: State<AppState>) -> Result<String, String> {
    let root = root_of(&state)?;
    run_cmd(Command::new("git").arg("-C").arg(&root).args([
        "log",
        "--all",
        "--topo-order",
        "--no-color",
        "-n",
        "300",
        "--format=%H%x1f%P%x1f%D%x1f%an%x1f%aI%x1f%s",
    ]))
}

/// Arquivos de um commit (estado e caminho), sem diff: só para o painel de detalhes.
#[tauri::command]
fn git_commit_files(hash: String, state: State<AppState>) -> Result<String, String> {
    if !valid_hash(&hash) {
        return Err("Commit inválido.".to_string());
    }
    let root = root_of(&state)?;
    run_cmd(Command::new("git").arg("-C").arg(&root).args([
        "show",
        "--name-status",
        "--format=",
        "--no-color",
        hash.as_str(),
    ]))
}

/// Branch principal usada para contar os commits à frente.
const MAIN_BRANCH: &str = "main";

// ---------- Git: dados do painel (estruturados, só leitura) ----------

/// Limite de refs lidas, para o painel continuar rápido em repositórios grandes.
const MAX_BRANCHES: usize = 100;

/// Uma branch local ou remota, com a distância até a main.
#[derive(Debug, Serialize, PartialEq, Clone)]
#[serde(rename_all = "camelCase")]
pub struct BranchInfo {
    /// Nome curto: "feat/x" para local, "origin/feat/x" para remota.
    pub name: String,
    pub remote: bool,
    /// Branch em que o projeto está agora.
    pub current: bool,
    /// Hash curto do commit da ponta.
    pub tip: String,
    /// Commits que a branch tem e a main não tem. None quando não existe main.
    pub ahead: Option<u32>,
    /// Commits que a main tem e a branch não tem.
    pub behind: Option<u32>,
}

/// Linhas adicionadas e removidas de um arquivo, comparando uma branch local com a main.
#[derive(Debug, Serialize, PartialEq, Clone)]
#[serde(rename_all = "camelCase")]
pub struct BranchDiffFile {
    pub branch: String,
    pub path: String,
    pub added: u32,
    pub removed: u32,
}

#[derive(Debug, PartialEq)]
struct RawRef {
    name: String,
    tip: String,
    current: bool,
    remote: bool,
}

/// Lê a saída de `git for-each-ref` no formato "refname hash marca-HEAD" (separados por espaço, que não existe em nome de ref).
/// Ignora o ponteiro `origin/HEAD`, que não é uma branch de verdade.
fn parse_refs(text: &str) -> Vec<RawRef> {
    text.lines()
        .filter_map(|line| {
            let mut parts = line.split_whitespace();
            let refname = parts.next()?;
            let tip = parts.next()?.to_string();
            let head = parts.next().unwrap_or("");
            let (name, remote) = if let Some(n) = refname.strip_prefix("refs/heads/") {
                (n, false)
            } else if let Some(n) = refname.strip_prefix("refs/remotes/") {
                if n.ends_with("/HEAD") {
                    return None;
                }
                (n, true)
            } else {
                return None;
            };
            Some(RawRef { name: name.to_string(), tip, current: head == "*", remote })
        })
        .collect()
}

/// Lê "esquerda<TAB>direita" de `git rev-list --left-right --count main...ref`.
/// A esquerda são os commits só da main (atrás) e a direita os commits só da branch (à frente).
fn parse_left_right(text: &str) -> Option<(u32, u32)> {
    let mut it = text.split_whitespace();
    let left = it.next()?.parse().ok()?;
    let right = it.next()?.parse().ok()?;
    Some((left, right))
}

/// Lê `git diff --numstat`: adicionadas, removidas e caminho. Binário ("-") não tem linhas e fica de fora.
fn parse_numstat(text: &str) -> Vec<(String, u32, u32)> {
    text.lines()
        .filter_map(|line| {
            let mut p = line.splitn(3, '\t');
            let added: u32 = p.next()?.parse().ok()?;
            let removed: u32 = p.next()?.parse().ok()?;
            let path = p.next()?;
            Some((path.to_string(), added, removed))
        })
        .collect()
}

fn list_refs(root: &Path, patterns: &[&str]) -> Result<Vec<RawRef>, String> {
    let mut cmd = Command::new("git");
    cmd.arg("-C")
        .arg(root)
        .args(["for-each-ref", "--format=%(refname) %(objectname:short) %(HEAD)"])
        .args(patterns);
    Ok(parse_refs(&run_cmd(&mut cmd)?))
}

fn branch_info_at(root: &Path) -> Result<Vec<BranchInfo>, String> {
    let refs = list_refs(root, &["refs/heads", "refs/remotes"])?;
    let has_main = refs.iter().any(|r| !r.remote && r.name == MAIN_BRANCH);
    let mut out = Vec::new();
    for r in refs.into_iter().take(MAX_BRANCHES) {
        let (ahead, behind) = if has_main {
            let spec = format!("{MAIN_BRANCH}...{}", r.name);
            let counts = run_cmd(Command::new("git").arg("-C").arg(root).args([
                "rev-list",
                "--left-right",
                "--count",
                spec.as_str(),
            ]))
            .ok()
            .and_then(|c| parse_left_right(&c));
            match counts {
                Some((left, right)) => (Some(right), Some(left)),
                None => (None, None),
            }
        } else {
            (None, None)
        };
        out.push(BranchInfo {
            name: r.name,
            remote: r.remote,
            current: r.current,
            tip: r.tip,
            ahead,
            behind,
        });
    }
    Ok(out)
}

fn branch_diffs_at(root: &Path) -> Result<Vec<BranchDiffFile>, String> {
    let refs = list_refs(root, &["refs/heads"])?;
    if !refs.iter().any(|r| r.name == MAIN_BRANCH) {
        return Err("Sem branch main para comparar as outras branches.".to_string());
    }
    let mut out = Vec::new();
    for r in refs
        .into_iter()
        .filter(|r| r.name != MAIN_BRANCH)
        .take(MAX_BRANCHES)
    {
        let spec = format!("{MAIN_BRANCH}...{}", r.name);
        let text = run_cmd(Command::new("git").arg("-C").arg(root).args([
            "diff",
            "--numstat",
            "--no-renames",
            "--no-color",
            spec.as_str(),
        ]))?;
        for (path, added, removed) in parse_numstat(&text) {
            out.push(BranchDiffFile { branch: r.name.clone(), path, added, removed });
        }
    }
    Ok(out)
}

/// Branches locais e remotas, com commits à frente e atrás da main.
#[tauri::command]
fn git_branch_info(state: State<AppState>) -> Result<Vec<BranchInfo>, String> {
    branch_info_at(&root_of(&state)?)
}

/// Arquivos que cada branch local muda em relação à main (merge-base), com linhas somadas e removidas.
#[tauri::command]
fn git_branch_diffs(state: State<AppState>) -> Result<Vec<BranchDiffFile>, String> {
    branch_diffs_at(&root_of(&state)?)
}

/// Uma entrada de `git worktree list --porcelain`, antes de juntar o status.
#[derive(Debug, PartialEq, Default)]
struct RawWorktree {
    path: String,
    head: String,
    branch: Option<String>,
    bare: bool,
    locked: bool,
    prunable: bool,
}

/// Lê a saída de `git worktree list --porcelain` (um bloco por worktree, separados por linha em branco).
fn parse_worktree_porcelain(text: &str) -> Vec<RawWorktree> {
    let mut out = Vec::new();
    let mut cur: Option<RawWorktree> = None;
    for line in text.lines() {
        if line.is_empty() {
            out.extend(cur.take());
            continue;
        }
        if let Some(path) = line.strip_prefix("worktree ") {
            out.extend(cur.take());
            cur = Some(RawWorktree { path: path.to_string(), ..Default::default() });
            continue;
        }
        let Some(w) = cur.as_mut() else { continue };
        if let Some(h) = line.strip_prefix("HEAD ") {
            w.head = h.to_string();
        } else if let Some(b) = line.strip_prefix("branch ") {
            w.branch = Some(b.strip_prefix("refs/heads/").unwrap_or(b).to_string());
        } else if line == "bare" {
            w.bare = true;
        } else if line.starts_with("locked") {
            w.locked = true;
        } else if line.starts_with("prunable") {
            w.prunable = true;
        }
    }
    out.extend(cur.take());
    out
}

/// Linhas de `git status --porcelain`: cada uma é uma alteração (ou arquivo novo).
fn count_changes(status: &str) -> u32 {
    status.lines().filter(|l| !l.trim().is_empty()).count() as u32
}

/// Número puro, como o `git rev-list --count` devolve.
fn parse_count(s: &str) -> Option<u32> {
    s.trim().parse().ok()
}

#[derive(Serialize)]
pub struct WorktreeStatus {
    path: String,
    name: String,
    branch: Option<String>,
    head: String,
    detached: bool,
    bare: bool,
    locked: bool,
    prunable: bool,
    /// A worktree da pasta aberta no app.
    is_current: bool,
    /// Arquivos alterados ou novos, sem commit.
    changes: u32,
    /// Commits que estão na worktree e não estão na main (None se a main não existir).
    ahead_of_main: Option<u32>,
    /// Ids dos terminais abertos dentro desta worktree.
    terminals: Vec<String>,
}

/// Lista as worktrees do repo com branch, alterações, commits à frente da main e terminais.
/// Só leitura: não cria nem remove worktree.
#[tauri::command]
fn git_worktrees(state: State<AppState>) -> Result<Vec<WorktreeStatus>, String> {
    let root = root_of(&state)?;
    let list = run_cmd(Command::new("git").arg("-C").arg(&root).args(["worktree", "list", "--porcelain"]))?;
    // Terminais guardam o cwd em que foram abertos; copiamos a lista para soltar o lock logo.
    let sessions: Vec<(String, PathBuf)> = state
        .terms
        .lock()
        .map_err(|e| e.to_string())?
        .iter()
        .map(|(id, s)| (id.clone(), s.cwd.clone()))
        .collect();
    let same_dir = |a: &Path, b: &Path| {
        a.canonicalize().unwrap_or_else(|_| a.to_path_buf())
            == b.canonicalize().unwrap_or_else(|_| b.to_path_buf())
    };

    let mut out = Vec::new();
    for w in parse_worktree_porcelain(&list) {
        if w.bare {
            continue;
        }
        let path = PathBuf::from(&w.path);
        // Pasta sumida (prunable) não tem como rodar git nela.
        let (changes, ahead) = if w.prunable {
            (0, None)
        } else {
            let changes = run_cmd(Command::new("git").arg("-C").arg(&path).args(["status", "--porcelain"]))
                .map(|s| count_changes(&s))
                .unwrap_or(0);
            let range = format!("{MAIN_BRANCH}..HEAD");
            let ahead = run_cmd(Command::new("git").arg("-C").arg(&path).args(["rev-list", "--count", range.as_str()]))
                .ok()
                .and_then(|s| parse_count(&s));
            (changes, ahead)
        };
        let terminals = sessions
            .iter()
            .filter(|(_, cwd)| same_dir(cwd, &path))
            .map(|(id, _)| id.clone())
            .collect();
        out.push(WorktreeStatus {
            name: path.file_name().map(|n| n.to_string_lossy().into_owned()).unwrap_or_default(),
            is_current: same_dir(&root, &path),
            head: w.head.chars().take(7).collect(),
            detached: w.branch.is_none(),
            branch: w.branch,
            bare: w.bare,
            locked: w.locked,
            prunable: w.prunable,
            changes,
            ahead_of_main: ahead,
            terminals,
            path: w.path,
        });
    }
    Ok(out)
}

/// Nome de branch seguro para `git worktree add -b`: sem opções (não começa com "-"), sem "..",
/// sem barras repetidas e só com letras, números, "-", "_", "." e "/".
fn valid_branch(s: &str) -> bool {
    !s.is_empty()
        && s.len() <= 100
        && !s.starts_with('-')
        && !s.starts_with('/')
        && !s.ends_with('/')
        && !s.ends_with('.')
        && !s.contains("..")
        && !s.contains("//")
        && !s.contains(".lock")
        && s.chars().all(|c| c.is_ascii_alphanumeric() || "-_./".contains(c))
}

/// Cria uma worktree com branch nova, a partir da main, numa pasta `wt-<branch>` ao lado do repo.
#[tauri::command]
fn git_worktree_add(branch: String, state: State<AppState>) -> Result<String, String> {
    if !valid_branch(&branch) {
        return Err("Nome de branch inválido. Use letras, números, -, _, . e /.".into());
    }
    let root = root_of(&state)?;
    let parent = root.parent().ok_or("A pasta do repositório não tem pasta pai")?;
    let folder = format!("wt-{}", branch.replace('/', "-"));
    let path = parent.join(&folder);
    if path.exists() {
        return Err(format!("Já existe uma pasta {folder} ao lado do repositório."));
    }
    run_cmd(Command::new("git").arg("-C").arg(&root).args(["worktree", "add", "-b", branch.as_str()]).arg(&path).arg(MAIN_BRANCH))?;
    Ok(path.display().to_string())
}

#[tauri::command]
fn github_prs(state: State<AppState>) -> Result<String, String> {
    let root = root_of(&state)?;
    run_cmd(Command::new("gh").current_dir(&root).args([
        "pr",
        "list",
        "--state",
        "all",
        "--limit",
        "30",
        "--json",
        "number,title,headRefName,baseRefName,author,isDraft,state,url",
    ]))
}

/// Detalhes de um PR aberto: branches de origem e destino e arquivos alterados.
#[tauri::command]
fn github_pr_detail(number: u32, state: State<AppState>) -> Result<String, String> {
    let root = root_of(&state)?;
    let num = number.to_string();
    run_cmd(Command::new("gh").current_dir(&root).args([
        "pr",
        "view",
        num.as_str(),
        "--json",
        "number,title,author,headRefName,baseRefName,url,isDraft,state,files",
    ]))
}

/// Hash de commit: de 7 a 40 caracteres hexadecimais (recusa opções como `--output=...`).
fn valid_hash(s: &str) -> bool {
    (7..=40).contains(&s.len()) && s.chars().all(|c| c.is_ascii_hexdigit())
}

// ---------- Terminal (PTY com Claude Code) ----------

/// Aceita só letras, números, hífen, ponto e sublinhado (ex.: claude-sonnet-5-6).
fn safe_token(s: &str, max: usize) -> bool {
    !s.is_empty() && s.len() <= max && s.chars().all(|c| c.is_ascii_alphanumeric() || "-._".contains(c))
}

/// Níveis aceitos por `claude --effort <nível>`.
fn valid_effort(s: &str) -> bool {
    matches!(s, "low" | "medium" | "high" | "xhigh" | "max")
}

/// Modelo reservado para o terminal simples (shell), que não abre o Claude Code.
const SHELL_MODEL: &str = "shell";

/// Shell do usuário ($SHELL); zsh se a variável não existir.
fn shell_bin() -> PathBuf {
    std::env::var("SHELL")
        .ok()
        .filter(|s| !s.is_empty())
        .map(PathBuf::from)
        .unwrap_or_else(|| PathBuf::from("/bin/zsh"))
}

/// Versão do Claude Code instalada, como `claude --version` mostra (ex.: "2.1.346 (Claude Code)").
#[tauri::command]
fn claude_version() -> Result<String, String> {
    run_cmd(Command::new(claude_bin()).arg("--version"))
}

/// Um id já usado (mesmo que a sessão tenha encerrado) não pode abrir outro terminal.
fn id_taken<V>(terms: &HashMap<String, V>, id: &str) -> bool {
    terms.contains_key(id)
}

/// Usa o binário instalado pelo instalador oficial; apps do Finder não veem ~/.local/bin no PATH.
fn claude_bin() -> PathBuf {
    if let Ok(home) = std::env::var("HOME") {
        let p = PathBuf::from(&home).join(".local/bin/claude");
        if p.exists() {
            return p;
        }
    }
    PathBuf::from("claude")
}

const STATUS_DIR: &str = ".config/minicode";

fn status_dir() -> Result<PathBuf, String> {
    let home = std::env::var("HOME").map_err(|_| "Pasta pessoal não encontrada".to_string())?;
    Ok(PathBuf::from(home).join(STATUS_DIR))
}

/// Cria um script que salva o JSON de status do Claude Code (inclui o uso do plano).
/// Só grava quando o JSON traz rate_limits (ver usage.rs).
/// Vale só para os terminais que o app abre, via `--settings`; a configuração global não muda.
fn ensure_statusline() -> Result<PathBuf, String> {
    let dir = status_dir()?;
    fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
    let script = dir.join("statusline.sh");
    let usage = dir.join(usage::USAGE_FILE);
    fs::write(&script, usage::statusline_script(&usage)).map_err(|e| e.to_string())?;
    use std::os::unix::fs::PermissionsExt;
    fs::set_permissions(&script, fs::Permissions::from_mode(0o755)).map_err(|e| e.to_string())?;
    let settings = dir.join("claude-settings.json");
    let cfg = format!(
        "{{\"statusLine\":{{\"type\":\"command\",\"command\":\"'{}'\"}}}}\n",
        script.display()
    );
    fs::write(&settings, cfg).map_err(|e| e.to_string())?;
    Ok(settings)
}

/// Último JSON de uso salvo pelo script (vazio se ainda não há sessão do app).
#[tauri::command]
fn claude_usage() -> String {
    status_dir()
        .ok()
        .and_then(|d| fs::read_to_string(d.join(usage::USAGE_FILE)).ok())
        .unwrap_or_default()
}

/// Histórico de amostras (uma linha JSON por amostra, as mais recentes).
#[tauri::command]
fn claude_usage_history() -> String {
    status_dir()
        .map(|d| usage::read_history(&d.join(usage::HISTORY_FILE)))
        .unwrap_or_default()
}

/// Uma leitura do arquivo de uso; grava amostra no histórico se a medição for nova.
fn sample_usage_once() -> Option<()> {
    let dir = status_dir().ok()?;
    let file = dir.join(usage::USAGE_FILE);
    let json = fs::read_to_string(&file).ok()?;
    let at = fs::metadata(&file)
        .ok()?
        .modified()
        .ok()?
        .duration_since(std::time::UNIX_EPOCH)
        .ok()?
        .as_secs();
    let sample = usage::sample_from(&json, at)?;
    usage::append_sample(&dir.join(usage::HISTORY_FILE), &sample).ok()?;
    Some(())
}

/// Amostrador em segundo plano: confere o arquivo de uso a cada 15 s enquanto o app roda.
fn start_usage_sampler() {
    std::thread::spawn(|| loop {
        let _ = sample_usage_once();
        std::thread::sleep(std::time::Duration::from_secs(15));
    });
}

#[tauri::command]
fn term_open(
    id: String,
    model: String,
    effort: String,
    app: AppHandle,
    state: State<AppState>,
) -> Result<(), String> {
    let root = root_of(&state)?;
    if !safe_token(&id, 64) {
        return Err("Identificador de terminal inválido".into());
    }
    if !safe_token(&model, 64) {
        return Err("Modelo inválido".into());
    }
    // "shell" é o terminal simples: abre o shell do usuário, sem Claude Code e sem esforço.
    let is_shell = model == SHELL_MODEL;
    if !is_shell && !valid_effort(&effort) {
        return Err("Esforço inválido".into());
    }
    // Sessões encerradas continuam no mapa até term_close, então o id segue reservado.
    let taken = {
        let terms = state.terms.lock().map_err(|e| e.to_string())?;
        id_taken(&*terms, &id)
    };
    if taken {
        return Err("Já existe um terminal com este identificador".into());
    }

    let pair = native_pty_system()
        .openpty(PtySize { rows: 24, cols: 80, pixel_width: 0, pixel_height: 0 })
        .map_err(|e| e.to_string())?;

    let path = format!(
        "{}/.local/bin:/opt/homebrew/bin:/usr/local/bin:{}",
        std::env::var("HOME").unwrap_or_default(),
        std::env::var("PATH").unwrap_or_default()
    );
    let mut cmd = if is_shell {
        // Shell de login: carrega o PATH do usuário, como um terminal normal.
        let mut c = CommandBuilder::new(shell_bin());
        c.arg("-l");
        c
    } else {
        let mut c = CommandBuilder::new(claude_bin());
        c.args(["--model", model.as_str(), "--effort", effort.as_str()]);
        if let Ok(settings) = ensure_statusline() {
            c.arg("--settings");
            c.arg(settings);
        }
        c
    };
    cmd.cwd(&root);
    cmd.env("TERM", "xterm-256color");
    cmd.env("PATH", path);

    let child = pair
        .slave
        .spawn_command(cmd)
        .map_err(|e| format!("Não consegui abrir o terminal: {e}"))?;
    drop(pair.slave);

    let mut reader = pair.master.try_clone_reader().map_err(|e| e.to_string())?;
    let writer = pair.master.take_writer().map_err(|e| e.to_string())?;

    {
        let mut terms = state.terms.lock().map_err(|e| e.to_string())?;
        // Confere de novo sob o mesmo lock: duas chamadas com o mesmo id não podem coexistir.
        if id_taken(&*terms, &id) {
            let mut child = child;
            let _ = child.kill();
            let _ = child.wait();
            return Err("Já existe um terminal com este identificador".into());
        }
        terms.insert(id.clone(), TermSession { master: pair.master, writer, child, cwd: root.clone() });
    }

    // Lê a saída do PTY e envia para a interface até o processo encerrar.
    let handle = app.clone();
    std::thread::spawn(move || {
        let mut buf = [0u8; 8192];
        loop {
            match reader.read(&mut buf) {
                Ok(0) | Err(_) => break,
                Ok(n) => {
                    let _ = handle.emit("term-data", TermData { id: id.clone(), data: buf[..n].to_vec() });
                }
            }
        }
        // Código de saída do processo: o app mostra "erro" quando não foi zero.
        let ok = {
            let state = handle.state::<AppState>();
            let guard = state.terms.lock().ok();
            guard
                .and_then(|mut terms| terms.get_mut(&id).and_then(|s| s.child.wait().ok()))
                .map(|st| st.success())
        };
        if let Some(ok) = ok {
            let _ = handle.emit("term-status", TermStatus { id: id.clone(), ok });
        }
        let _ = handle.emit("term-exit", id);
    });
    Ok(())
}

#[tauri::command]
fn term_write(id: String, data: String, state: State<AppState>) -> Result<(), String> {
    let mut terms = state.terms.lock().map_err(|e| e.to_string())?;
    let session = terms.get_mut(&id).ok_or("Terminal não encontrado")?;
    session.writer.write_all(data.as_bytes()).map_err(|e| e.to_string())?;
    session.writer.flush().map_err(|e| e.to_string())
}

#[tauri::command]
fn term_resize(id: String, cols: u16, rows: u16, state: State<AppState>) -> Result<(), String> {
    let terms = state.terms.lock().map_err(|e| e.to_string())?;
    let session = terms.get(&id).ok_or("Terminal não encontrado")?;
    session
        .master
        .resize(PtySize { rows: rows.max(1), cols: cols.max(1), pixel_width: 0, pixel_height: 0 })
        .map_err(|e| e.to_string())
}

#[tauri::command]
fn term_close(id: String, state: State<AppState>) -> Result<(), String> {
    let removed = state.terms.lock().map_err(|e| e.to_string())?.remove(&id);
    if let Some(mut session) = removed {
        let _ = session.child.kill();
        let _ = session.child.wait();
    }
    Ok(())
}

/// O "Quit" padrão do macOS encerra o app sem passar pelo fechamento da janela, e as edições
/// não salvas se perderiam. Trocamos por um item que fecha a janela: a interface pergunta antes.
#[cfg(target_os = "macos")]
fn menu_do_app(app: &AppHandle) -> tauri::Result<Menu<tauri::Wry>> {
    let menu = Menu::default(app)?;
    if let Some(MenuItemKind::Submenu(sub)) = menu.items()?.into_iter().next() {
        // No menu padrão, "Quit" é o último item do primeiro submenu.
        sub.remove_at(sub.items()?.len().saturating_sub(1))?;
        let rotulo = format!("Quit {}", app.package_info().name);
        sub.append(&MenuItem::with_id(app, MENU_SAIR, rotulo, true, Some("CmdOrCtrl+Q"))?)?;
    }
    Ok(menu)
}

#[cfg(target_os = "macos")]
fn ao_escolher_menu(app: &AppHandle, event: MenuEvent) {
    if event.id().as_ref() != MENU_SAIR {
        return;
    }
    match app.get_webview_window("main") {
        Some(janela) => {
            // A pergunta precisa aparecer mesmo com a janela minimizada.
            let _ = janela.unminimize();
            let _ = janela.set_focus();
            let _ = janela.close();
        }
        None => app.exit(0),
    }
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let builder = tauri::Builder::default();
    #[cfg(target_os = "macos")]
    let builder = builder.menu(menu_do_app).on_menu_event(ao_escolher_menu);
    builder
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_opener::init())
        .manage(AppState::default())
        .setup(|_app| {
            start_usage_sampler();
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            open_workspace,
            startup_folder,
            list_dir,
            read_file,
            write_file,
            git_status,
            git_branches,
            git_log,
            git_diff,
            git_graph,
            git_commit_files,
            git_branch_info,
            git_branch_diffs,
            git_worktrees,
            git_worktree_add,
            github_prs,
            github_pr_detail,
            term_open,
            term_write,
            term_resize,
            term_close,
            claude_version,
            claude_usage,
            claude_usage_history,
        ])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}

#[cfg(test)]
mod tests {
    use super::{gravar, id_taken, inside_root, safe_token, shell_bin, valid_branch, valid_effort, valid_hash, SHELL_MODEL};
    use super::{CONFLITO_ALTERADO, CONFLITO_APAGADO};
    use std::collections::HashMap;
    use std::fs;
    use std::path::{Path, PathBuf};

    #[test]
    fn id_taken_recusa_id_ja_usado_mesmo_com_sessao_encerrada() {
        // O mapa guarda a sessão até term_close; aqui o valor é um marcador simples.
        let mut terms: HashMap<String, bool> = HashMap::new();
        terms.insert("t1".to_string(), true);
        assert!(id_taken(&terms, "t1"));
        assert!(!id_taken(&terms, "t2"));
    }

    /// Cria uma pasta temporária única para cada teste (sem dependências extras).
    fn temp_tree(name: &str) -> PathBuf {
        let nanos = std::time::SystemTime::now()
            .duration_since(std::time::UNIX_EPOCH)
            .unwrap()
            .as_nanos();
        let base = std::env::temp_dir().join(format!("minicode-test-{name}-{}-{nanos}", std::process::id()));
        fs::create_dir_all(base.join("workspace/src")).unwrap();
        fs::write(base.join("workspace/src/main.rs"), "fn main() {}").unwrap();
        fs::write(base.join("secret.txt"), "fora").unwrap();
        base.canonicalize().unwrap()
    }

    fn root_of(base: &Path) -> PathBuf {
        base.join("workspace").canonicalize().unwrap()
    }

    /// Pasta de teste, a pasta aberta e o caminho de `src/main.rs` (conteúdo "fn main() {}").
    fn arquivo_aberto(name: &str) -> (PathBuf, PathBuf, String) {
        let base = temp_tree(name);
        let root = root_of(&base);
        let file = root.join("src/main.rs").to_str().unwrap().to_string();
        (base, root, file)
    }

    #[test]
    fn gravar_escreve_quando_o_disco_e_o_que_foi_lido() {
        let (_, root, file) = arquivo_aberto("gravar-ok");
        gravar(&root, &file, "novo", Some("fn main() {}")).unwrap();
        assert_eq!(fs::read_to_string(&file).unwrap(), "novo");
    }

    #[test]
    fn gravar_nao_passa_por_cima_de_mudanca_de_fora() {
        let (_, root, file) = arquivo_aberto("gravar-alterado");
        fs::write(&file, "do agente").unwrap();
        let erro = gravar(&root, &file, "meu", Some("fn main() {}")).unwrap_err();
        assert_eq!(erro, CONFLITO_ALTERADO);
        assert_eq!(fs::read_to_string(&file).unwrap(), "do agente");
    }

    #[test]
    fn gravar_nao_recria_arquivo_apagado() {
        let (_, root, file) = arquivo_aberto("gravar-apagado");
        fs::remove_file(&file).unwrap();
        let erro = gravar(&root, &file, "meu", Some("fn main() {}")).unwrap_err();
        assert_eq!(erro, CONFLITO_APAGADO);
        assert!(!Path::new(&file).exists());
    }

    #[test]
    fn gravar_trata_pasta_apagada_como_arquivo_apagado() {
        let (_, root, file) = arquivo_aberto("gravar-sem-pasta");
        fs::remove_dir_all(root.join("src")).unwrap();
        let erro = gravar(&root, &file, "meu", Some("fn main() {}")).unwrap_err();
        assert_eq!(erro, CONFLITO_APAGADO);
        assert!(!root.join("src").exists());
        // "Manter a minha versão" recria a pasta e o arquivo.
        gravar(&root, &file, "meu", None).unwrap();
        assert_eq!(fs::read_to_string(&file).unwrap(), "meu");
    }

    #[test]
    fn gravar_manter_a_minha_confere_o_disco_de_novo() {
        let (_, root, file) = arquivo_aberto("gravar-duas-vezes");
        // A pergunta foi feita vendo "do agente"; enquanto ela estava na tela, o disco mudou de novo.
        fs::write(&file, "do agente, de novo").unwrap();
        let erro = gravar(&root, &file, "meu", Some("do agente")).unwrap_err();
        assert_eq!(erro, CONFLITO_ALTERADO);
        assert_eq!(fs::read_to_string(&file).unwrap(), "do agente, de novo");
        // Respondida a segunda pergunta, com a versão nova vista, grava.
        gravar(&root, &file, "meu", Some("do agente, de novo")).unwrap();
        assert_eq!(fs::read_to_string(&file).unwrap(), "meu");
    }

    #[test]
    fn gravar_sem_versao_esperada_nao_substitui_arquivo_que_voltou() {
        let (_, root, file) = arquivo_aberto("gravar-voltou");
        fs::write(&file, "voltou").unwrap();
        let erro = gravar(&root, &file, "meu", None).unwrap_err();
        assert_eq!(erro, CONFLITO_ALTERADO);
        assert_eq!(fs::read_to_string(&file).unwrap(), "voltou");
    }

    #[test]
    fn gravar_aceita_quando_o_disco_ja_tem_o_mesmo_conteudo() {
        let (_, root, file) = arquivo_aberto("gravar-repetido");
        fs::write(&file, "meu").unwrap();
        gravar(&root, &file, "meu", Some("fn main() {}")).unwrap();
        assert_eq!(fs::read_to_string(&file).unwrap(), "meu");
    }

    #[test]
    fn gravar_recusa_fora_da_pasta_e_atalho_quebrado() {
        let (base, root, _) = arquivo_aberto("gravar-fora");
        let fora = root.join("src/../../secret.txt");
        assert!(gravar(&root, fora.to_str().unwrap(), "x", None).is_err());
        assert_eq!(fs::read_to_string(base.join("secret.txt")).unwrap(), "fora");

        let atalho = root.join("atalho");
        std::os::unix::fs::symlink(base.join("ainda-nao-existe"), &atalho).unwrap();
        assert!(gravar(&root, atalho.to_str().unwrap(), "x", None).is_err());
        assert!(!base.join("ainda-nao-existe").exists());
    }

    #[test]
    fn inside_root_aceita_arquivo_existente_dentro_da_pasta() {
        let base = temp_tree("in-ok");
        let root = root_of(&base);
        let file = root.join("src/main.rs");
        assert_eq!(inside_root(&root, file.to_str().unwrap()).unwrap(), file);
    }

    #[test]
    fn inside_root_aceita_arquivo_novo_dentro_da_pasta() {
        let base = temp_tree("in-new");
        let root = root_of(&base);
        let novo = root.join("src/novo.rs");
        assert_eq!(inside_root(&root, novo.to_str().unwrap()).unwrap(), novo);
    }

    #[test]
    fn inside_root_recusa_caminho_absoluto_fora_da_pasta() {
        let base = temp_tree("abs");
        let root = root_of(&base);
        let fora = base.join("secret.txt");
        assert!(inside_root(&root, fora.to_str().unwrap()).is_err());
    }

    #[test]
    fn inside_root_recusa_subida_com_dois_pontos() {
        let base = temp_tree("dotdot");
        let root = root_of(&base);
        let escape = root.join("src/../../secret.txt");
        assert!(inside_root(&root, escape.to_str().unwrap()).is_err());
    }

    #[test]
    fn inside_root_recusa_novo_arquivo_com_pasta_pai_fora() {
        let base = temp_tree("dotdot-novo");
        let root = root_of(&base);
        let escape = root.join("../novo-fora.txt");
        assert!(inside_root(&root, escape.to_str().unwrap()).is_err());
    }

    #[test]
    fn inside_root_nao_confunde_pasta_com_mesmo_prefixo() {
        // "workspace-extra" começa com o texto de "workspace", mas não está dentro dela.
        let base = temp_tree("prefixo");
        let root = root_of(&base);
        let irma = base.join("workspace-extra");
        fs::create_dir_all(&irma).unwrap();
        fs::write(irma.join("a.txt"), "x").unwrap();
        assert!(inside_root(&root, irma.join("a.txt").to_str().unwrap()).is_err());
    }

    #[cfg(unix)]
    #[test]
    fn inside_root_recusa_link_simbolico_para_fora() {
        let base = temp_tree("symlink");
        let root = root_of(&base);
        let link = root.join("atalho");
        std::os::unix::fs::symlink(base.join("secret.txt"), &link).unwrap();
        assert!(inside_root(&root, link.to_str().unwrap()).is_err());
    }

    #[test]
    fn inside_root_recusa_caminho_vazio() {
        let base = temp_tree("vazio");
        let root = root_of(&base);
        assert!(inside_root(&root, "").is_err());
    }

    #[test]
    fn safe_token_aceita_ids_e_modelos_validos() {
        assert!(safe_token("claude-sonnet-5-6", 64));
        assert!(safe_token("t1a2b3c4", 64));
        assert!(safe_token("a.b_c-1", 64));
    }

    #[test]
    fn terminal_comum_usa_modelo_reservado_sem_esforco() {
        assert!(safe_token(SHELL_MODEL, 64));
        assert!(!valid_effort(SHELL_MODEL));
        assert!(!shell_bin().as_os_str().is_empty());
    }

    #[test]
    fn safe_token_recusa_vazio_e_longo_demais() {
        assert!(!safe_token("", 64));
        assert!(safe_token(&"a".repeat(64), 64));
        assert!(!safe_token(&"a".repeat(65), 64));
    }

    #[test]
    fn safe_token_recusa_separadores_espacos_e_comandos() {
        for ruim in ["../x", "a/b", "a\\b", "a b", "a;rm -rf", "$(id)", "a|b", "a\nb", "é", "a\0b"] {
            assert!(!safe_token(ruim, 64), "deveria recusar {ruim:?}");
        }
    }

    #[test]
    fn valid_effort_aceita_os_niveis_do_cli_e_recusa_o_resto() {
        for ok in ["low", "medium", "high", "xhigh", "max"] {
            assert!(valid_effort(ok), "deveria aceitar {ok:?}");
        }
        for ruim in ["", "HIGH", "ultra", "high --x", "maxx"] {
            assert!(!valid_effort(ruim), "deveria recusar {ruim:?}");
        }
    }

    #[test]
    fn valid_hash_aceita_hash_e_recusa_opcoes_e_lixo() {
        assert!(valid_hash("abc1234"));
        assert!(valid_hash("0123456789abcdef0123456789abcdef01234567"));
        for ruim in ["", "abc", "--output=x", "zzzzzzz", "abc1234 ", &"a".repeat(41)] {
            assert!(!valid_hash(ruim), "deveria recusar {ruim:?}");
        }
    }

    #[test]
    fn parse_worktree_porcelain_le_blocos_com_branch_detached_locked_e_prunable() {
        let texto = "worktree /repo\nHEAD 1111111aaaa\nbranch refs/heads/sprint-4\n\n\
worktree /repo-dev2\nHEAD 2222222bbbb\nbranch refs/heads/sprint-4-dev2\nlocked motivo\n\n\
worktree /repo-solta\nHEAD 3333333cccc\ndetached\nprunable gitdir file points to non-existent location\n\n\
worktree /repo.git\nbare\n";
        let w = super::parse_worktree_porcelain(texto);
        assert_eq!(w.len(), 4);
        assert_eq!(w[0].path, "/repo");
        assert_eq!(w[0].branch.as_deref(), Some("sprint-4"));
        assert!(!w[0].locked && !w[0].prunable && !w[0].bare);
        assert!(w[1].locked);
        assert_eq!(w[1].branch.as_deref(), Some("sprint-4-dev2"));
        assert_eq!(w[2].branch, None);
        assert!(w[2].prunable);
        assert!(w[3].bare);
    }

    #[test]
    fn parse_worktree_porcelain_aceita_texto_vazio_e_sem_quebra_final() {
        assert!(super::parse_worktree_porcelain("").is_empty());
        let w = super::parse_worktree_porcelain("worktree /a\nHEAD abc\nbranch refs/heads/main");
        assert_eq!(w.len(), 1);
        assert_eq!(w[0].branch.as_deref(), Some("main"));
    }

    #[test]
    fn count_changes_conta_linhas_nao_vazias_do_status() {
        assert_eq!(super::count_changes(""), 0);
        assert_eq!(super::count_changes(" M src/a.ts\n?? novo.txt\n"), 2);
    }

    #[test]
    fn parse_count_aceita_numero_e_recusa_lixo() {
        assert_eq!(super::parse_count("3\n"), Some(3));
        assert_eq!(super::parse_count("0"), Some(0));
        assert_eq!(super::parse_count("fatal: bad revision"), None);
        assert_eq!(super::parse_count(""), None);
    }

    #[test]
    fn valid_branch_aceita_nomes_comuns_e_recusa_opcoes_e_caminhos_ruins() {
        for ok in ["feat/login", "fix-porta_1.2", "main"] {
            assert!(valid_branch(ok), "deveria aceitar {ok:?}");
        }
        for ruim in ["", "-x", "--force", "a..b", "a//b", "/a", "a/", "a.", "a b", "a;rm", "$(id)", "a.lock", "é"] {
            assert!(!valid_branch(ruim), "deveria recusar {ruim:?}");
        }
    }
}

#[cfg(test)]
mod git_painel_tests {
    use super::*;
    use std::fs;
    use std::path::PathBuf;

    #[test]
    fn parse_refs_separa_local_remota_e_ignora_origin_head() {
        let text = "refs/heads/main a1b2c3d *\n\
                    refs/heads/feat/x d4e5f6a\n\
                    refs/remotes/origin/feat/x d4e5f6a\n\
                    refs/remotes/origin/HEAD a1b2c3d\n";
        let refs = parse_refs(text);
        assert_eq!(refs.len(), 3);
        assert_eq!(refs[0], RawRef { name: "main".into(), tip: "a1b2c3d".into(), current: true, remote: false });
        assert_eq!(refs[1].name, "feat/x");
        assert!(!refs[1].current && !refs[1].remote);
        assert_eq!(refs[2].name, "origin/feat/x");
        assert!(refs[2].remote);
    }

    #[test]
    fn parse_left_right_le_atras_e_a_frente() {
        // Esquerda = só na main (atrás); direita = só na branch (à frente).
        assert_eq!(parse_left_right("2\t3\n"), Some((2, 3)));
        assert_eq!(parse_left_right("0\t0"), Some((0, 0)));
        assert_eq!(parse_left_right(""), None);
        assert_eq!(parse_left_right("x\ty"), None);
    }

    #[test]
    fn parse_numstat_conta_linhas_e_pula_binario() {
        let text = "10\t0\tdocs/README.md\n8\t1\tserver.js\n-\t-\timagem.png\n";
        assert_eq!(
            parse_numstat(text),
            vec![
                ("docs/README.md".to_string(), 10, 0),
                ("server.js".to_string(), 8, 1),
            ]
        );
    }

    fn git_ok(dir: &Path, args: &[&str]) {
        let out = Command::new("git")
            .arg("-C")
            .arg(dir)
            .args(["-c", "user.name=teste", "-c", "user.email=teste@exemplo.invalid"])
            .args(["-c", "commit.gpgsign=false", "-c", "init.defaultBranch=main"])
            .args(args)
            .output()
            .expect("git disponível no teste");
        assert!(
            out.status.success(),
            "git {:?} falhou: {}",
            args,
            String::from_utf8_lossy(&out.stderr)
        );
    }

    fn temp_repo(name: &str) -> PathBuf {
        let nanos = std::time::SystemTime::now()
            .duration_since(std::time::UNIX_EPOCH)
            .unwrap()
            .as_nanos();
        let dir = std::env::temp_dir().join(format!("minicode-git-{name}-{}-{nanos}", std::process::id()));
        fs::create_dir_all(&dir).unwrap();
        let dir = dir.canonicalize().unwrap();
        git_ok(&dir, &["init", "-q", "-b", "main"]);
        dir
    }

    #[test]
    fn painel_git_le_distancia_da_main_e_diferencas_de_cada_branch() {
        let repo = temp_repo("painel");
        fs::write(repo.join("a.txt"), "1\n2\n3\n").unwrap();
        git_ok(&repo, &["add", "."]);
        git_ok(&repo, &["commit", "-q", "-m", "inicial"]);

        // feat/x: dois commits de diferença: a.txt ganha 2 linhas e b.txt é novo (1 linha).
        git_ok(&repo, &["checkout", "-q", "-b", "feat/x"]);
        fs::write(repo.join("a.txt"), "1\n2\n3\n4\n5\n").unwrap();
        fs::write(repo.join("b.txt"), "novo\n").unwrap();
        git_ok(&repo, &["add", "."]);
        git_ok(&repo, &["commit", "-q", "-m", "feat"]);

        // main segue em frente: feat/x fica 1 commit à frente e 1 atrás.
        git_ok(&repo, &["checkout", "-q", "main"]);
        fs::write(repo.join("c.txt"), "main\n").unwrap();
        git_ok(&repo, &["add", "."]);
        git_ok(&repo, &["commit", "-q", "-m", "main"]);

        let info = branch_info_at(&repo).unwrap();
        let main = info.iter().find(|b| b.name == "main").unwrap();
        assert!(main.current && !main.remote);
        assert_eq!((main.ahead, main.behind), (Some(0), Some(0)));
        let feat = info.iter().find(|b| b.name == "feat/x").unwrap();
        assert!(!feat.current);
        assert_eq!((feat.ahead, feat.behind), (Some(1), Some(1)));
        assert!(!feat.tip.is_empty());

        let diffs = branch_diffs_at(&repo).unwrap();
        assert!(diffs.iter().all(|d| d.branch == "feat/x"), "a main não aparece");
        let a = diffs.iter().find(|d| d.path == "a.txt").unwrap();
        assert_eq!((a.added, a.removed), (2, 0));
        let b = diffs.iter().find(|d| d.path == "b.txt").unwrap();
        assert_eq!((b.added, b.removed), (1, 0));
        assert_eq!(diffs.len(), 2);

        let _ = fs::remove_dir_all(&repo);
    }

    #[test]
    fn diffs_recusa_repositorio_sem_main() {
        let repo = temp_repo("sem-main");
        git_ok(&repo, &["checkout", "-q", "--orphan", "outra"]);
        let err = branch_diffs_at(&repo).unwrap_err();
        assert!(err.contains("main"));
        let _ = fs::remove_dir_all(&repo);
    }
}
