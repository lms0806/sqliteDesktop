mod sftp;
use serde::{Deserialize, Serialize};
use std::{
    io::{Read, Write},
    path::Path,
    process::{Command, Stdio},
    sync::Mutex,
    thread,
    time::{Duration, Instant},
};
use tauri::{AppHandle, Manager, State, async_runtime::spawn_blocking};

#[derive(Clone, Deserialize)]
pub struct Profile {
    pub host: String,
    pub port: u16,
    pub user: String,
    pub key: String,
}
pub struct RemoteState(pub Mutex<Option<Profile>>);
#[derive(Serialize)]
pub struct Entry {
    path: String,
    directory: bool,
}

fn transport(p: &Profile, subsystem: bool) -> Result<Command, String> {
    if p.port == 0
        || p.host.is_empty()
        || p.host.starts_with('-')
        || !p
            .host
            .chars()
            .all(|c| c.is_ascii_alphanumeric() || "._-:[]".contains(c))
        || p.user.is_empty()
        || p.user.starts_with('-')
        || !p
            .user
            .chars()
            .all(|c| c.is_ascii_alphanumeric() || "._-".contains(c))
    {
        return Err("서버 주소, 사용자, 포트를 확인하세요.".into());
    }
    if !p.key.is_empty() && !Path::new(&p.key).is_file() {
        return Err("개인 키 파일을 찾을 수 없습니다.".into());
    }
    let mut cmd = Command::new("ssh");
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        cmd.creation_flags(0x08000000);
    }
    cmd.args(["-p", &p.port.to_string(), "-l", &p.user]);
    if !p.key.is_empty() {
        cmd.arg("-i").arg(&p.key).args(["-o", "IdentitiesOnly=yes"]);
    }
    if subsystem {
        cmd.arg("-s");
    }
    cmd.args([
        "-T",
        "-o",
        "BatchMode=yes",
        "-o",
        "StrictHostKeyChecking=yes",
        "-o",
        "ConnectTimeout=10",
        "-o",
        "ServerAliveInterval=10",
        "-o",
        "ServerAliveCountMax=2",
        &p.host,
    ]);
    Ok(cmd)
}
fn profile(state: State<RemoteState>) -> Result<Profile, String> {
    state
        .0
        .lock()
        .map_err(|e| e.to_string())?
        .clone()
        .ok_or("SSH 연결이 필요합니다.".into())
}
fn quote(value: &str) -> String {
    format!("'{}'", value.replace('\'', "'\\''"))
}

// Drain both pipes concurrently and enforce a wall-clock deadline, including stalled output.
fn run(p: &Profile, command: &str, input: String) -> Result<String, String> {
    let mut child = transport(p, false)?
        .arg(command)
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped())
        .spawn()
        .map_err(|e| format!("OpenSSH 실행 실패 (ssh 설치 확인): {e}"))?;
    let mut stdin = child.stdin.take().ok_or("SSH stdin 없음")?;
    let stdout = child.stdout.take().ok_or("SSH stdout 없음")?;
    let stderr = child.stderr.take().ok_or("SSH stderr 없음")?;
    let writer = thread::spawn(move || stdin.write_all(input.as_bytes()));
    let reader = thread::spawn(move || {
        let mut bytes = Vec::new();
        stdout
            .take(8 * 1024 * 1024 + 1)
            .read_to_end(&mut bytes)
            .map(|_| bytes)
    });
    let errors = thread::spawn(move || {
        let mut bytes = Vec::new();
        stderr.take(65537).read_to_end(&mut bytes).map(|_| bytes)
    });
    let start = Instant::now();
    let status = loop {
        if let Some(status) = child.try_wait().map_err(|e| e.to_string())? {
            break status;
        }
        if start.elapsed() > Duration::from_secs(45) {
            let _ = child.kill();
            let _ = child.wait();
            return Err("SSH 작업 제한 시간(45초)을 초과했습니다.".into());
        }
        thread::sleep(Duration::from_millis(25));
    };
    let output = reader
        .join()
        .map_err(|_| "SSH 출력 읽기 실패")?
        .map_err(|e| e.to_string())?;
    let error = errors
        .join()
        .map_err(|_| "SSH 오류 읽기 실패")?
        .map_err(|e| e.to_string())?;
    if !status.success() {
        return Err(format!(
            "SSH 실행 실패: {}",
            String::from_utf8_lossy(&error).trim()
        ));
    }
    writer
        .join()
        .map_err(|_| "SSH 입력 실패")?
        .map_err(|e| e.to_string())?;
    if output.len() > 8 * 1024 * 1024 {
        return Err("결과가 8MB를 초과했습니다. LIMIT을 추가하세요.".into());
    }
    String::from_utf8(output).map_err(|e| e.to_string())
}
fn connect(state: State<RemoteState>, p: Profile) -> Result<(), String> {
    run(&p, "true", String::new())?;
    *state.0.lock().map_err(|e| e.to_string())? = Some(p);
    Ok(())
}
fn list(state: State<RemoteState>, path: String) -> Result<Vec<Entry>, String> {
    if !path.starts_with('/') || path.contains(['\0', '\r', '\n']) {
        return Err("절대 경로를 입력하세요.".into());
    }
    sftp::list(&profile(state)?, &path)
}
fn query(
    state: State<RemoteState>,
    path: String,
    sql: String,
) -> Result<Vec<serde_json::Map<String, serde_json::Value>>, String> {
    if !path.starts_with('/') || path.contains(['\0', '\r', '\n']) {
        return Err("원격 DB는 절대 경로를 입력하세요.".into());
    }
    let statement = sql.trim().trim_end_matches(';').trim();
    if statement.contains(';')
        || statement
            .lines()
            .any(|line| line.trim_start().starts_with('.'))
        || !super::is_read_only_sql(statement)
    {
        return Err("단일 조회 SQL만 실행할 수 있습니다. CLI 명령은 허용되지 않습니다.".into());
    }
    let output = run(
        &profile(state)?,
        &format!("timeout 30s sqlite3 -readonly -json -bail {}", quote(&path)),
        format!(".timeout 3000\nPRAGMA query_only=ON;\n{statement};\n"),
    )?;
    if output.trim().is_empty() {
        return Ok(Vec::new());
    }
    let rows: Vec<serde_json::Map<String, serde_json::Value>> =
        serde_json::from_str(&output).map_err(|e| format!("SQLite JSON 결과 해석 실패: {e}"))?;
    if rows.len() > 10_000 {
        return Err("최대 10,000행까지 조회할 수 있습니다. LIMIT을 추가하세요.".into());
    }
    Ok(rows)
}
#[tauri::command]
pub fn remote_disconnect(state: State<RemoteState>) -> Result<(), String> {
    *state.0.lock().map_err(|e| e.to_string())? = None;
    Ok(())
}
#[tauri::command]
pub async fn remote_connect(app: AppHandle, profile: Profile) -> Result<(), String> {
    spawn_blocking(move || connect(app.state(), profile))
        .await
        .map_err(|e| e.to_string())?
}
#[tauri::command]
pub async fn remote_list(app: AppHandle, path: String) -> Result<Vec<Entry>, String> {
    spawn_blocking(move || list(app.state(), path))
        .await
        .map_err(|e| e.to_string())?
}
#[tauri::command]
pub async fn remote_query(
    app: AppHandle,
    path: String,
    sql: String,
) -> Result<Vec<serde_json::Map<String, serde_json::Value>>, String> {
    spawn_blocking(move || query(app.state(), path, sql))
        .await
        .map_err(|e| e.to_string())?
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn shell_paths_are_quoted() {
        assert_eq!(quote("/tmp/a'b.db"), "'/tmp/a'\\''b.db'");
        assert_eq!(quote("/tmp/$(id).db"), "'/tmp/$(id).db'");
    }
    #[test]
    fn rejects_option_injection() {
        let p = Profile {
            host: "-oProxyCommand=bad".into(),
            port: 22,
            user: "user".into(),
            key: String::new(),
        };
        assert!(transport(&p, false).is_err());
    }
    #[test]
    fn openssh_uses_strict_noninteractive_authentication() {
        let p = Profile {
            host: "server".into(),
            port: 2222,
            user: "user".into(),
            key: String::new(),
        };
        let c = transport(&p, false).expect("valid profile");
        let args: Vec<_> = c
            .get_args()
            .map(|a| a.to_string_lossy().into_owned())
            .collect();
        assert!(args.contains(&"StrictHostKeyChecking=yes".into()));
        assert!(args.contains(&"BatchMode=yes".into()));
    }
}
