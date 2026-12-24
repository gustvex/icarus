use notify::{Event, RecommendedWatcher, RecursiveMode, Watcher};
use portable_pty::{native_pty_system, Child, CommandBuilder, MasterPty, PtySize};
use serde::{Deserialize, Serialize};
use std::collections::HashMap;
use std::ffi::OsStr;
use std::fs;
use std::io::{Read, Write};
use std::path::{Path, PathBuf};
use std::process::Command;
use std::sync::Mutex;
use tauri::{AppHandle, Emitter, State};

/// Pastas e arquivos que nunca aparecem na árvore nem disparam atualização.
const IGNORED: &[&str] = &[".git", "node_modules", "target", "dist", ".DS_Store"];
/// Limite para abrir um arquivo no editor (evita travar com arquivos enormes).
const MAX_FILE_BYTES: u64 = 2 * 1024 * 1024;
const ANTHROPIC_URL: &str = "https://api.anthropic.com/v1/messages";
const ANTHROPIC_VERSION: &str = "2023-06-01";
/// Onde a chave pode ficar salva, relativo à pasta pessoal do usuário.
/// Apps abertos pelo Finder não herdam variáveis do shell, por isso existe este arquivo.
const KEY_FILE: &str = ".config/minicode/anthropic_api_key";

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
}

#[derive(Serialize, Clone)]
struct TermData {
    id: String,
    data: Vec<u8>,
}

#[derive(Serialize)]
pub struct Entry {
    name: String,
    path: String,
    is_dir: bool,
}

#[derive(Serialize, Deserialize, Clone)]
pub struct ChatMessage {
    role: String,
    content: String,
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

/// Primeira pasta passada na linha de comando (ex.: `open -a minicode --args <pasta>`).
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

#[tauri::command]
fn write_file(path: String, content: String, state: State<AppState>) -> Result<(), String> {
    let root = root_of(&state)?;
    let file = inside_root(&root, &path)?;
    fs::write(&file, content).map_err(|e| e.to_string())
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
        "--format=%H%x1f%P%x1f%D%x1f%an%x1f%ar%x1f%s",
    ]))
}

#[derive(Serialize)]
pub struct BranchStat {
    branch: String,
    ahead: u32,
    behind: u32,
    fork: String,
    ok: bool,
}

/// Compara cada branch de PR com a `main`: quantos commits ela tem à frente e atrás.
#[tauri::command]
fn git_branch_stats(branches: Vec<String>, state: State<AppState>) -> Result<Vec<BranchStat>, String> {
    let root = root_of(&state)?;
    let mut out = Vec::new();
    for branch in branches.into_iter().take(40) {
        let valid = !branch.is_empty()
            && branch.len() <= 120
            && branch.chars().all(|c| c.is_ascii_alphanumeric() || "-._/".contains(c))
            && !branch.contains("..");
        if !valid {
            out.push(BranchStat { branch, ahead: 0, behind: 0, fork: String::new(), ok: false });
            continue;
        }
        let counts = run_cmd(Command::new("git").arg("-C").arg(&root).args([
            "rev-list",
            "--left-right",
            "--count",
            &format!("main...{branch}"),
        ]));
        let fork = run_cmd(Command::new("git").arg("-C").arg(&root).args([
            "merge-base",
            "main",
            &branch,
        ]));
        match (counts, fork) {
            (Ok(c), Ok(f)) => {
                let mut nums = c.split_whitespace().map(|n| n.parse::<u32>().unwrap_or(0));
                let behind = nums.next().unwrap_or(0);
                let ahead = nums.next().unwrap_or(0);
                out.push(BranchStat { branch, ahead, behind, fork: f.trim().to_string(), ok: true });
            }
            _ => out.push(BranchStat { branch, ahead: 0, behind: 0, fork: String::new(), ok: false }),
        }
    }
    Ok(out)
}

#[tauri::command]
fn github_prs(state: State<AppState>) -> Result<String, String> {
    let root = root_of(&state)?;
    run_cmd(Command::new("gh").current_dir(&root).args([
        "pr",
        "list",
        "--limit",
        "30",
        "--json",
        "number,title,headRefName,author,isDraft,url",
    ]))
}

// ---------- Terminal (PTY com Claude Code) ----------

/// Aceita só letras, números, hífen, ponto e sublinhado (ex.: claude-sonnet-5-6).
fn safe_token(s: &str, max: usize) -> bool {
    !s.is_empty() && s.len() <= max && s.chars().all(|c| c.is_ascii_alphanumeric() || "-._".contains(c))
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

#[tauri::command]
fn term_open(
    id: String,
    model: String,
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

    let pair = native_pty_system()
        .openpty(PtySize { rows: 24, cols: 80, pixel_width: 0, pixel_height: 0 })
        .map_err(|e| e.to_string())?;

    let path = format!(
        "{}/.local/bin:/opt/homebrew/bin:/usr/local/bin:{}",
        std::env::var("HOME").unwrap_or_default(),
        std::env::var("PATH").unwrap_or_default()
    );
    let mut cmd = CommandBuilder::new(claude_bin());
    cmd.args(["--model", model.as_str()]);
    cmd.cwd(&root);
    cmd.env("TERM", "xterm-256color");
    cmd.env("PATH", path);

    let child = pair
        .slave
        .spawn_command(cmd)
        .map_err(|e| format!("Não consegui abrir o Claude Code: {e}"))?;
    drop(pair.slave);

    let mut reader = pair.master.try_clone_reader().map_err(|e| e.to_string())?;
    let writer = pair.master.take_writer().map_err(|e| e.to_string())?;

    state.terms.lock().map_err(|e| e.to_string())?.insert(
        id.clone(),
        TermSession { master: pair.master, writer, child },
    );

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

// ---------- Anthropic ----------

fn key_path() -> Result<PathBuf, String> {
    let home = std::env::var("HOME").map_err(|_| "Pasta pessoal não encontrada")?;
    Ok(PathBuf::from(home).join(KEY_FILE))
}

fn anthropic_key() -> Option<String> {
    if let Ok(k) = std::env::var("ANTHROPIC_API_KEY") {
        if !k.trim().is_empty() {
            return Some(k.trim().to_string());
        }
    }
    let path = key_path().ok()?;
    fs::read_to_string(path)
        .ok()
        .map(|s| s.trim().to_string())
        .filter(|s| !s.is_empty())
}

#[tauri::command]
fn has_anthropic_key() -> bool {
    anthropic_key().is_some()
}

#[tauri::command]
fn save_anthropic_key(key: String) -> Result<(), String> {
    let key = key.trim();
    if key.is_empty() {
        return Err("A chave está vazia".into());
    }
    let path = key_path()?;
    if let Some(dir) = path.parent() {
        fs::create_dir_all(dir).map_err(|e| e.to_string())?;
    }
    fs::write(&path, key).map_err(|e| e.to_string())?;
    // Só o seu usuário pode ler o arquivo.
    use std::os::unix::fs::PermissionsExt;
    fs::set_permissions(&path, fs::Permissions::from_mode(0o600)).map_err(|e| e.to_string())
}

#[tauri::command]
async fn ask_claude(model: String, messages: Vec<ChatMessage>) -> Result<String, String> {
    let key = anthropic_key().ok_or_else(|| {
        "Nenhuma chave da Anthropic. Salve sua chave no painel Claude.".to_string()
    })?;
    let body = serde_json::json!({
        "model": model,
        "max_tokens": 4096,
        "messages": messages,
    });
    let resp = reqwest::Client::new()
        .post(ANTHROPIC_URL)
        .header("x-api-key", key)
        .header("anthropic-version", ANTHROPIC_VERSION)
        .json(&body)
        .send()
        .await
        .map_err(|e| format!("Sem conexão com a Anthropic: {e}"))?;

    let status = resp.status();
    let value: serde_json::Value = resp.json().await.map_err(|e| e.to_string())?;
    if !status.is_success() {
        let msg = value["error"]["message"]
            .as_str()
            .unwrap_or("erro desconhecido");
        return Err(format!("Anthropic ({status}): {msg}"));
    }
    Ok(value["content"]
        .as_array()
        .map(|blocks| {
            blocks
                .iter()
                .filter_map(|b| b["text"].as_str())
                .collect::<Vec<_>>()
                .join("")
        })
        .unwrap_or_default())
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_opener::init())
        .manage(AppState::default())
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
            git_branch_stats,
            github_prs,
            term_open,
            term_write,
            term_resize,
            term_close,
            has_anthropic_key,
            save_anthropic_key,
            ask_claude,
        ])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
