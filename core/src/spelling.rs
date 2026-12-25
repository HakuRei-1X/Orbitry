//! One bounded, serial Windows dictionary worker. Only individual words reach stdin.
use axum::Json;
use serde_json::Value;
use std::{process::Stdio, time::Duration};
use tokio::{
    io::{AsyncBufReadExt, AsyncWriteExt, BufReader},
    process::Command,
    sync::{mpsc, oneshot, Mutex},
    time::timeout,
};
const SCRIPT: &str = r#"
$ErrorActionPreference = 'Stop'
[Console]::InputEncoding = [Console]::OutputEncoding = New-Object System.Text.UTF8Encoding($false)
Add-Type -AssemblyName PresentationFramework
$box = New-Object System.Windows.Controls.TextBox
$box.Language = [Windows.Markup.XmlLanguage]::GetLanguage('en-US')
$box.SpellCheck.IsEnabled = $true
while ($null -ne ($word = [Console]::ReadLine())) {
  $box.Text = $word
  $issue = $box.GetSpellingError(0)
  $list = @($issue.Suggestions | Where-Object { $_ } | Select-Object -First 5)
  [Console]::WriteLine((ConvertTo-Json -Compress -InputObject @{misspelled=($null -ne $issue);suggestions=$list}))
}
"#;
type Item = (String, oneshot::Sender<Value>);
static QUEUE: Mutex<Option<mpsc::Sender<Item>>> = Mutex::const_new(None);

fn valid(word: &str) -> bool {
    (2..=48).contains(&word.chars().count())
        && word.starts_with(|c: char| c.is_ascii_alphabetic())
        && word
            .chars()
            .all(|c| c.is_ascii_alphabetic() || matches!(c, '\'' | '’'))
}

async fn worker(mut queue: mpsc::Receiver<Item>) -> std::io::Result<()> {
    let mut cmd = Command::new("powershell.exe");
    #[cfg(windows)]
    cmd.creation_flags(0x08000000);
    let mut proc = cmd
        .args(["-NoProfile", "-NonInteractive", "-STA", "-Command", SCRIPT])
        .env_remove("ORBITRY_CORE_KEY")
        .kill_on_drop(true)
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .stderr(Stdio::null())
        .spawn()?;
    let mut input = proc.stdin.take().unwrap();
    let mut lines = BufReader::new(proc.stdout.take().unwrap()).lines();
    while let Ok(Some((word, reply))) = timeout(Duration::from_secs(45), queue.recv()).await {
        if reply.is_closed() {
            continue;
        }
        input.write_all(format!("{word}\n").as_bytes()).await?;
        let Ok(Ok(Some(line))) = timeout(Duration::from_secs(6), lines.next_line()).await else {
            break;
        };
        let Ok(value) = serde_json::from_str(&line) else {
            break;
        };
        let _ = reply.send(value);
    }
    Ok(())
}

pub async fn handle(Json(req): Json<Value>) -> Json<Value> {
    let Some(word) = req["word"].as_str().filter(|s| valid(s)) else {
        return Json(Value::Null);
    };
    let (tx, rx) = oneshot::channel();
    {
        let mut slot = QUEUE.lock().await;
        if slot.as_ref().is_none_or(|s| s.is_closed()) {
            let (sender, receiver) = mpsc::channel(7);
            tokio::spawn(worker(receiver));
            *slot = Some(sender);
        }
        if slot
            .as_ref()
            .unwrap()
            .try_send((word.to_owned(), tx))
            .is_err()
        {
            return Json(Value::Null);
        }
    }
    Json(
        timeout(Duration::from_secs(7), rx)
            .await
            .ok()
            .and_then(Result::ok)
            .unwrap_or(Value::Null),
    )
}

#[test]
fn single_words() {
    assert!(valid("don't") && valid("can’t"));
    for s in ["x", "a\nb", "hello there", "'abc", "abc1", ""] {
        assert!(!valid(s))
    }
    assert!(!valid(&"a".repeat(49)));
}
