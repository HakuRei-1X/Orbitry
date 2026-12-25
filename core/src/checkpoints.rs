//! Only use the shadow repository prepared and serialized by checkpoints.mjs.
use axum::Json;
use serde::Deserialize;
use serde_json::{json, Value};
use std::{path::PathBuf, process::Stdio, time::Duration};
use tokio::{io::AsyncReadExt, process::Command, time::timeout};

#[derive(Deserialize)]
pub struct Job {
    repo: String,
    cwd: PathBuf,
    label: Option<String>,
    hash: Option<String>,
    cap: Option<usize>,
}

fn hex(s: &str, n: usize) -> bool {
    s.len() == n && s.bytes().all(|c| c.is_ascii_hexdigit())
}

impl Job {
    async fn git(&self, dir: &PathBuf, args: &[&str], limit: usize) -> Option<String> {
        let mut cmd = Command::new("git");
        #[cfg(windows)]
        cmd.creation_flags(0x08000000);
        let mut child = cmd
            .current_dir(&self.cwd)
            .arg("--git-dir")
            .arg(dir)
            .arg("--work-tree")
            .arg(&self.cwd)
            .args([
                "-c",
                "core.autocrlf=false",
                "-c",
                "core.safecrlf=false",
                "-c",
                "core.longpaths=true",
                "-c",
                "core.quotepath=false",
                "-c",
                "user.name=Orbitry",
                "-c",
                "user.email=orbitry@localhost",
                "-c",
                "commit.gpgsign=false",
            ])
            .args(args)
            .env_remove("ORBITRY_CORE_KEY")
            .stdin(Stdio::null())
            .stderr(Stdio::null())
            .stdout(Stdio::piped())
            .kill_on_drop(true)
            .spawn()
            .ok()?;
        let mut stdout = child.stdout.take()?;
        let mut data = Vec::new();
        timeout(Duration::from_secs(120), async {
            (&mut stdout)
                .take(limit as u64)
                .read_to_end(&mut data)
                .await
                .ok()?;
            tokio::io::copy(&mut stdout, &mut tokio::io::sink())
                .await
                .ok()?;
            child
                .wait()
                .await
                .ok()?
                .success()
                .then(|| String::from_utf8_lossy(&data).trim().to_string())
        })
        .await
        .ok()?
    }
    async fn run(&self) -> Option<Value> {
        if !hex(&self.repo, 16) || !self.cwd.is_absolute() {
            return None;
        }
        let dir = PathBuf::from(std::env::var_os("ORBITRY_CHECKPOINTS")?)
            .join(format!("{}.git", self.repo));
        let marker = std::fs::read_to_string(dir.join("orbitry-folder.txt")).or_else(|_| std::fs::read_to_string(dir.join("tandem-folder.txt"))).ok()?;
        if std::fs::canonicalize(marker).ok()? != self.cwd.canonicalize().ok()? {
            return None;
        }
        if self.hash.as_ref().is_some_and(|h| !hex(h, 40)) {
            return None;
        }
        self.git(&dir, &["add", "-A", "--ignore-errors", "."], 0)
            .await?;
        if let Some(hash) = &self.hash {
            let stats = self
                .git(
                    &dir,
                    &["diff", "--cached", "--numstat", "-M", hash],
                    64 << 20,
                )
                .await?;
            let cap = self.cap.unwrap_or(400000).min(64 << 20);
            let patch = self
                .git(
                    &dir,
                    &["diff", "--cached", "-M", hash],
                    (4 * cap + 8).min(64 << 20),
                )
                .await?;
            let files: Vec<_> = stats
                .lines()
                .filter_map(|line| {
                    let mut fields = line.splitn(3, '\t');
                    let add = fields.next()?.parse::<u64>().ok();
                    let del = fields.next()?.parse::<u64>().ok();
                    Some(json!({"add":add,"del":del,"path":fields.next()?}))
                })
                .collect();
            let mut used = 0;
            let end = patch
                .char_indices()
                .find(|(_, c)| {
                    used += c.len_utf16();
                    used > cap
                })
                .map(|(i, _)| i);
            let result = match end {
                Some(i) => format!("{}\n[diff trimmed]", &patch[..i]),
                None => patch,
            };
            return Some(json!({"files":files,"patch":result,"trimmed":end.is_some()}));
        }
        self.git(
            &dir,
            &[
                "commit",
                "-q",
                "--allow-empty",
                "--no-verify",
                "-m",
                self.label.as_deref()?,
            ],
            0,
        )
        .await?;
        let hash = self.git(&dir, &["rev-parse", "HEAD"], 128).await?;
        hex(&hash, 40).then(|| json!({"hash":hash}))
    }
}
pub async fn handle(Json(job): Json<Job>) -> Json<Value> {
    Json(
        job.run()
            .await
            .unwrap_or_else(|| json!({"error":"Checkpoint unavailable."})),
    )
}
