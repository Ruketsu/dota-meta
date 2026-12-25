use sha2::{Digest, Sha256};
use std::{fs, io::{Read, Write}, path::PathBuf, process::Command};
use tauri::{ipc::Channel, AppHandle};

/// Ставим только сборки из релизов этого проекта.
const SOURCE: &str = "https://github.com/Ruketsu/dota-meta/releases/download/";
const LIMIT: u64 = 200 * 1024 * 1024;

fn download(url: &str, sha256: &str, mut progress: impl FnMut(u8)) -> Result<PathBuf, String> {
    if !url.starts_with(SOURCE) || !url.ends_with(".exe") {
        return Err("неизвестный адрес обновления".into());
    }
    let tls = ureq::tls::TlsConfig::builder().provider(ureq::tls::TlsProvider::NativeTls).root_certs(ureq::tls::RootCerts::PlatformVerifier).build();
    let agent: ureq::Agent = ureq::Agent::config_builder().tls_config(tls).https_only(true).build().into();
    let mut response = agent.get(url).call().map_err(|e| format!("файл не скачался ({e})"))?;
    let total = response.body().content_length().unwrap_or(0);
    let mut body = response.body_mut().with_config().limit(LIMIT).reader();

    let dir = std::env::temp_dir().join("dota-meta-update");
    fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
    let path = dir.join("dota-meta-setup.exe");
    let mut file = fs::File::create(&path).map_err(|e| e.to_string())?;
    let (mut hash, mut buffer, mut done, mut shown) = (Sha256::new(), vec![0u8; 64 * 1024], 0u64, 0u8);
    loop {
        let n = body.read(&mut buffer).map_err(|e| format!("загрузка прервалась ({e})"))?;
        if n == 0 { break; }
        hash.update(&buffer[..n]);
        file.write_all(&buffer[..n]).map_err(|e| e.to_string())?;
        done += n as u64;
        let percent = if total > 0 { (done * 100 / total).min(100) as u8 } else { 0 };
        if percent != shown { shown = percent; progress(percent); }
    }
    drop(file);
    let got: String = hash.finalize().iter().map(|b| format!("{b:02x}")).collect();
    if !got.eq_ignore_ascii_case(sha256) {
        let _ = fs::remove_file(&path);
        return Err("контрольная сумма файла не совпала".into());
    }
    Ok(path)
}

#[tauri::command]
pub async fn install_update(app: AppHandle, url: String, sha256: String, progress: Channel<u8>) -> Result<(), String> {
    let path = tauri::async_runtime::spawn_blocking(move || download(&url, &sha256, |p| { let _ = progress.send(p); }))
        .await
        .map_err(|e| e.to_string())??;
    // /P — окно с ходом установки без вопросов, /R — открыть приложение после неё.
    Command::new(path).args(["/P", "/R"]).spawn().map_err(|e| format!("установщик не запустился ({e})"))?;
    app.exit(0);
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    const URL: &str = "https://github.com/Ruketsu/dota-meta/releases/download/v0.2.0/dota-meta-0.2.0-windows-x64-setup.exe";
    const SHA: &str = "89bafa39ce7457c7db6657caf9703818dbea20e4f6481b81562c5ce5a5d78e77";

    /// Нужен интернет: cargo test -- --ignored
    #[test]
    #[ignore]
    fn downloads_and_checks_hash() {
        let mut last = 0;
        assert_eq!(fs::metadata(download(URL, SHA, |p| last = p).unwrap()).unwrap().len(), 3_594_165);
        assert_eq!(last, 100);
        assert!(download(URL, &"0".repeat(64), |_| {}).unwrap_err().contains("сумма"));
    }

    #[test]
    fn rejects_other_sources() {
        assert!(download("https://example.com/a.exe", SHA, |_| {}).is_err());
    }
}
