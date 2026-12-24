//! Uso do plano do Claude Code: script do statusline, amostras e histórico.
//! O script grava o JSON do Claude Code só quando ele traz `rate_limits`.
//! Um terminal novo, antes da primeira resposta, manda `rate_limits` vazio,
//! e esse JSON não pode apagar o último uso conhecido.

use serde_json::{json, Value};
use std::fs;
use std::path::Path;

/// Arquivo com o último JSON de uso, escrito pelo script.
pub const USAGE_FILE: &str = "claude-usage.json";
/// Histórico de amostras, uma linha JSON por amostra.
pub const HISTORY_FILE: &str = "claude-usage-history.jsonl";
/// Intervalo mínimo entre duas amostras do histórico.
pub const SAMPLE_GAP_SECS: u64 = 60;
/// Quantas linhas o histórico guarda (as mais recentes).
pub const HISTORY_MAX_LINES: usize = 2000;

#[derive(Debug, Clone, PartialEq)]
pub struct Sample {
    /// Segundos desde a época: horário da medição.
    pub at: u64,
    /// Porcentagem usada da janela de 5 horas.
    pub five_hour: f64,
    /// Porcentagem usada da janela semanal.
    pub seven_day: f64,
}

/// Script do statusline: grava o JSON só se `rate_limits` for um objeto (não null, não ausente).
pub fn statusline_script(usage: &Path) -> String {
    let path = usage.display().to_string();
    r#"#!/bin/sh
# Icarus: grava o uso do plano só quando o Claude Code envia rate_limits.
input=$(cat)
if printf '%s' "$input" | grep -Eq '"rate_limits"[[:space:]]*:[[:space:]]*\{'; then
  printf '%s' "$input" > '__USAGE__.tmp' && mv '__USAGE__.tmp' '__USAGE__'
fi
"#
    .replace("__USAGE__", &path)
}

/// Amostra do JSON do Claude Code, ou None se `rate_limits` estiver vazio ou incompleto.
/// `resets_at` (número ou texto ISO) não entra aqui: a tela o interpreta.
pub fn sample_from(json: &str, at: u64) -> Option<Sample> {
    let v: Value = serde_json::from_str(json).ok()?;
    let limits = v.get("rate_limits")?.as_object()?;
    let five_hour = limits.get("five_hour")?.get("used_percentage")?.as_f64()?;
    let seven_day = limits.get("seven_day")?.get("used_percentage")?.as_f64()?;
    Some(Sample { at, five_hour, seven_day })
}

/// Acrescenta a amostra ao histórico, com intervalo mínimo e limite de linhas.
/// Devolve false quando a amostra é recente demais e não foi gravada.
pub fn append_sample(history: &Path, s: &Sample) -> std::io::Result<bool> {
    let mut lines: Vec<String> = fs::read_to_string(history)
        .unwrap_or_default()
        .lines()
        .filter(|l| !l.trim().is_empty())
        .map(str::to_string)
        .collect();

    let last_at = lines
        .last()
        .and_then(|l| serde_json::from_str::<Value>(l).ok())
        .and_then(|v| v.get("t").and_then(Value::as_u64));
    if let Some(last) = last_at {
        if s.at < last + SAMPLE_GAP_SECS {
            return Ok(false);
        }
    }

    lines.push(json!({ "t": s.at, "five_hour": s.five_hour, "seven_day": s.seven_day }).to_string());
    if lines.len() > HISTORY_MAX_LINES {
        let excess = lines.len() - HISTORY_MAX_LINES;
        lines.drain(..excess);
    }
    let mut out = lines.join("\n");
    out.push('\n');
    fs::write(history, out)?;
    Ok(true)
}

/// Conteúdo do histórico (vazio se ainda não existe).
pub fn read_history(history: &Path) -> String {
    fs::read_to_string(history).unwrap_or_default()
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::io::Write;
    use std::process::{Command, Stdio};

    /// Pasta temporária única para cada teste.
    fn scratch(name: &str) -> std::path::PathBuf {
        let dir = std::env::temp_dir().join(format!("icarus-usage-{name}-{}", std::process::id()));
        let _ = fs::remove_dir_all(&dir);
        fs::create_dir_all(&dir).unwrap();
        dir
    }

    const COM_LIMITES: &str = r#"{"session_id":"x","rate_limits":{"five_hour":{"used_percentage":9,"resets_at":1767000000},"seven_day":{"used_percentage":34,"resets_at":"2026-12-28T12:00:00Z"}}}"#;
    const LIMITES_VAZIOS: &str = r#"{"session_id":"x","rate_limits":null}"#;
    const SEM_LIMITES: &str = r#"{"session_id":"x","cost":{"total_cost_usd":0}}"#;

    #[test]
    fn amostra_com_rate_limits_numericos_e_texto_iso() {
        let s = sample_from(COM_LIMITES, 1000).expect("deve haver amostra");
        assert_eq!(s, Sample { at: 1000, five_hour: 9.0, seven_day: 34.0 });
        // resets_at em número ou texto não muda a amostra.
        let so_iso = COM_LIMITES.replace("1767000000", "\"2026-12-28T12:00:00Z\"");
        assert!(sample_from(&so_iso, 1000).is_some());
    }

    #[test]
    fn json_sem_rate_limits_nao_gera_amostra() {
        assert!(sample_from(LIMITES_VAZIOS, 1000).is_none());
        assert!(sample_from(SEM_LIMITES, 1000).is_none());
        assert!(sample_from("", 1000).is_none());
        assert!(sample_from("não é json", 1000).is_none());
    }

    #[test]
    fn script_so_grava_quando_ha_rate_limits() {
        let dir = scratch("script");
        let usage = dir.join(USAGE_FILE);
        let script = dir.join("statusline.sh");
        fs::write(&script, statusline_script(&usage)).unwrap();

        let rodar = |entrada: &str| {
            let mut filho = Command::new("sh")
                .arg(&script)
                .stdin(Stdio::piped())
                .spawn()
                .expect("sh deve existir");
            filho.stdin.take().unwrap().write_all(entrada.as_bytes()).unwrap();
            assert!(filho.wait().unwrap().success());
        };

        // 1) Com limites: grava.
        rodar(COM_LIMITES);
        assert_eq!(fs::read_to_string(&usage).unwrap(), COM_LIMITES);

        // 2) rate_limits null (terminal novo): não sobrescreve.
        rodar(LIMITES_VAZIOS);
        assert_eq!(fs::read_to_string(&usage).unwrap(), COM_LIMITES);

        // 3) Sem a chave rate_limits: também não sobrescreve.
        rodar(SEM_LIMITES);
        assert_eq!(fs::read_to_string(&usage).unwrap(), COM_LIMITES);

        // 4) Espaços no JSON (rate_limits : { ... }) continuam valendo.
        let com_espacos = COM_LIMITES.replace("\"rate_limits\":", "\"rate_limits\" : ");
        rodar(&com_espacos);
        assert_eq!(fs::read_to_string(&usage).unwrap(), com_espacos);

        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn historico_respeita_intervalo_e_limite() {
        let dir = scratch("historico");
        let hist = dir.join(HISTORY_FILE);
        let amostra = |at| Sample { at, five_hour: 10.0, seven_day: 20.0 };

        assert!(append_sample(&hist, &amostra(1000)).unwrap());
        // Dentro de 60 s da última: não grava.
        assert!(!append_sample(&hist, &amostra(1030)).unwrap());
        assert!(append_sample(&hist, &amostra(1100)).unwrap());
        assert_eq!(read_history(&hist).lines().count(), 2);

        // Muitas amostras: fica só com as HISTORY_MAX_LINES mais recentes.
        for i in 0..(HISTORY_MAX_LINES as u64 + 50) {
            append_sample(&hist, &amostra(2000 + i * 60)).unwrap();
        }
        let conteudo = read_history(&hist);
        let linhas: Vec<&str> = conteudo.lines().collect();
        assert_eq!(linhas.len(), HISTORY_MAX_LINES);
        let ultima: Value = serde_json::from_str(linhas.last().unwrap()).unwrap();
        assert_eq!(ultima["t"].as_u64(), Some(2000 + (HISTORY_MAX_LINES as u64 + 49) * 60));

        let _ = fs::remove_dir_all(&dir);
    }
}
