//! Minimal SFTP v3 directory reader over OpenSSH, following DepPilot's transport.
use super::{Entry, Profile, transport};
use std::{
    io::{Read, Write},
    process::{Child, Stdio},
    sync::{Arc, Mutex, mpsc},
    thread,
    time::Duration,
};
struct Packet {
    data: Vec<u8>,
    position: usize,
}
impl Packet {
    fn take(&mut self, n: usize) -> Result<&[u8], String> {
        let end = self.position.checked_add(n).ok_or("SFTP overflow")?;
        let bytes = self
            .data
            .get(self.position..end)
            .ok_or("Truncated SFTP packet")?;
        self.position = end;
        Ok(bytes)
    }
    fn number(&mut self) -> Result<u32, String> {
        Ok(u32::from_be_bytes(
            self.take(4)?.try_into().map_err(|_| "SFTP integer")?,
        ))
    }
    fn bytes(&mut self) -> Result<Vec<u8>, String> {
        let n = usize::try_from(self.number()?).map_err(|_| "SFTP size")?;
        Ok(self.take(n)?.to_vec())
    }
    fn text(&mut self) -> Result<String, String> {
        String::from_utf8(self.bytes()?).map_err(|e| e.to_string())
    }
    fn attributes(&mut self) -> Result<u32, String> {
        let flags = self.number()?;
        if flags & 1 != 0 {
            self.take(8)?;
        }
        if flags & 2 != 0 {
            self.take(8)?;
        }
        let mode = if flags & 4 != 0 { self.number()? } else { 0 };
        if flags & 8 != 0 {
            self.take(8)?;
        }
        if flags & 0x80000000 != 0 {
            let count = self.number()?;
            if count > 1024 {
                return Err("SFTP attributes limit".into());
            }
            for _ in 0..count {
                self.bytes()?;
                self.bytes()?;
            }
        }
        Ok(mode)
    }
}
fn string(bytes: &[u8], body: &mut Vec<u8>) -> Result<(), String> {
    body.extend(
        u32::try_from(bytes.len())
            .map_err(|_| "SFTP size")?
            .to_be_bytes(),
    );
    body.extend(bytes);
    Ok(())
}
struct Client {
    input: Box<dyn Write>,
    output: Box<dyn Read>,
    id: u32,
}
impl Client {
    fn send(&mut self, data: &[u8]) -> Result<(), String> {
        self.input
            .write_all(
                &u32::try_from(data.len())
                    .map_err(|_| "SFTP size")?
                    .to_be_bytes(),
            )
            .and_then(|()| self.input.write_all(data))
            .and_then(|()| self.input.flush())
            .map_err(|e| e.to_string())
    }
    fn receive(&mut self) -> Result<Packet, String> {
        let mut n = [0; 4];
        self.output
            .read_exact(&mut n)
            .map_err(|e| format!("SFTP 연결 실패: {e}"))?;
        let n = usize::try_from(u32::from_be_bytes(n)).map_err(|_| "SFTP size")?;
        if n > 1048576 {
            return Err("SFTP packet limit".into());
        }
        let mut data = vec![0; n];
        self.output
            .read_exact(&mut data)
            .map_err(|e| e.to_string())?;
        Ok(Packet { data, position: 0 })
    }
    fn request(&mut self, kind: u8, body: &[u8]) -> Result<(u8, Packet), String> {
        self.id = self.id.wrapping_add(1);
        let mut data = vec![kind];
        data.extend(self.id.to_be_bytes());
        data.extend(body);
        self.send(&data)?;
        let mut p = self.receive()?;
        let kind = *p.take(1)?.first().ok_or("SFTP type")?;
        if p.number()? != self.id {
            return Err("SFTP response mismatch".into());
        }
        Ok((kind, p))
    }
    fn directory(&mut self, path: &str) -> Result<Vec<Entry>, String> {
        self.send(&[1, 0, 0, 0, 3])?;
        let mut version = self.receive()?;
        if version.take(1)? != [2] || version.number()? != 3 {
            return Err("SFTP v3가 필요합니다.".into());
        }
        let mut body = Vec::new();
        string(path.as_bytes(), &mut body)?;
        let (kind, mut p) = self.request(11, &body)?;
        if kind != 102 {
            return Err("원격 폴더를 열지 못했습니다. 경로와 권한을 확인하세요.".into());
        }
        let handle = p.bytes()?;
        let mut body = Vec::new();
        string(&handle, &mut body)?;
        let mut entries = Vec::new();
        loop {
            let (kind, mut p) = self.request(12, &body)?;
            if kind == 101 {
                if p.number()? == 1 {
                    break;
                }
                return Err("SFTP 폴더 조회 실패".into());
            }
            if kind != 104 {
                return Err("Invalid SFTP directory response".into());
            }
            let count = p.number()?;
            if count > 4096 {
                return Err("SFTP entry limit".into());
            }
            for _ in 0..count {
                let name = p.text()?;
                p.bytes()?;
                let mode = p.attributes()?;
                if name == "." || name == ".." {
                    continue;
                }
                if name.is_empty() || name.contains(['/', '\0', '\r', '\n']) {
                    return Err("Unsupported filename".into());
                }
                entries.push(Entry {
                    path: format!("{}/{}", path.trim_end_matches('/'), name),
                    directory: mode & 0o170000 == 0o040000,
                });
                if entries.len() > 10000 {
                    return Err("SFTP entry limit".into());
                }
            }
        }
        let (kind, mut reply) = self.request(4, &body)?;
        if kind != 101 || reply.number()? != 0 {
            return Err("SFTP close failed".into());
        }
        Ok(entries)
    }
}
struct Process(Arc<Mutex<Child>>);
impl Drop for Process {
    fn drop(&mut self) {
        if let Ok(mut c) = self.0.lock() {
            let _ = c.kill();
            let _ = c.wait();
        }
    }
}
pub(super) fn list(profile: &Profile, path: &str) -> Result<Vec<Entry>, String> {
    let mut child = transport(profile, true)?
        .arg("sftp")
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .stderr(Stdio::null())
        .spawn()
        .map_err(|e| e.to_string())?;
    let input = child.stdin.take().ok_or("SFTP stdin")?;
    let output = child.stdout.take().ok_or("SFTP stdout")?;
    let process = Process(Arc::new(Mutex::new(child)));
    let killer = Arc::clone(&process.0);
    let (done, wait) = mpsc::channel::<()>();
    let watchdog = thread::spawn(move || {
        if wait.recv_timeout(Duration::from_secs(45)).is_err()
            && let Ok(mut c) = killer.lock()
        {
            let _ = c.kill();
        }
    });
    let result = Client {
        input: Box::new(input),
        output: Box::new(output),
        id: 0,
    }
    .directory(path);
    let _ = done.send(());
    let _ = watchdog.join();
    drop(process);
    result
}
