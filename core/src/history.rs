//! Saved Local chats: one JSON file per chat, separate from the Agents history.
//! Same file format and replies as board/local-history.mjs, so either backend can read the other's files.
use serde_json::{json, Map, Value};
use std::fs;
use std::path::{Path, PathBuf};
use std::time::{SystemTime, UNIX_EPOCH};

const MAX_MSGS: usize = 400;
const MAX_CHARS: usize = 200_000;
const MAX_CHATS: usize = 300;

pub struct History {
    dir: PathBuf,
}

fn now() -> u64 {
    SystemTime::now().duration_since(UNIX_EPOCH).map(|d| d.as_millis() as u64).unwrap_or(0)
}

fn valid_id(id: &str) -> bool {
    (6..=32).contains(&id.len()) && id.bytes().all(|b| b.is_ascii_lowercase() || b.is_ascii_digit())
}

/// Match JS UTF-16 budgets and keep the last complete scalar at a split pair.
fn cut(s: &str, mut remaining: usize) -> String {
    for (offset, c) in s.char_indices() {
        if c.len_utf16() > remaining {
            return s[..offset].to_owned();
        }
        remaining -= c.len_utf16();
    }
    s.to_owned()
}

fn collapse(s: &str) -> String {
    // ECMAScript whitespace includes the BOM but excludes NEXT LINE.
    s.split(|c: char| c == '\u{feff}' || (c.is_whitespace() && c != '\u{85}'))
        .filter(|part| !part.is_empty())
        .collect::<Vec<_>>()
        .join(" ")
}

fn new_id() -> String {
    let mut b = [0u8; 8];
    getrandom::fill(&mut b).expect("random");
    b.iter().map(|x| format!("{x:02x}")).collect()
}

fn clean(list: Option<&Value>) -> Vec<Value> {
    let items: Vec<Value> = list
        .and_then(Value::as_array)
        .map(|a| {
            a.iter()
                .filter_map(|m| {
                    let role = m.get("role")?.as_str()?;
                    let content = m.get("content")?.as_str()?;
                    (role == "user" || role == "assistant").then(|| json!({"role": role, "content": cut(content, MAX_CHARS)}))
                })
                .collect()
        })
        .unwrap_or_default();
    let skip = items.len().saturating_sub(MAX_MSGS);
    items.into_iter().skip(skip).collect()
}

fn title_of(msgs: &[Value]) -> String {
    let first = msgs.iter().find(|m| m["role"] == "user").and_then(|m| m["content"].as_str()).unwrap_or("New chat");
    let t = cut(&collapse(first), 80);
    if t.is_empty() { "New chat".into() } else { t }
}

fn summary(c: &Value) -> Value {
    json!({
        "id": c["id"], "title": c["title"], "model": c["model"],
        "created": c["created"], "updated": c["updated"],
        "count": c["messages"].as_array().map_or(0, |a| a.len()),
    })
}

fn err(msg: &str) -> Value {
    json!({ "error": msg })
}

impl History {
    pub fn new(dir: impl AsRef<Path>) -> Self {
        let dir = dir.as_ref().to_path_buf();
        let _ = fs::create_dir_all(&dir);
        Self { dir }
    }
    fn file(&self, id: &str) -> PathBuf {
        self.dir.join(format!("{id}.json"))
    }
    fn read(&self, id: &str) -> Option<Value> {
        let v: Value = serde_json::from_slice(&fs::read(self.file(id)).ok()?).ok()?;
        v.get("messages")?.as_array()?;
        if !valid_id(id) || v.get("id")?.as_str()? != id {
            return None;
        }
        Some(v)
    }
    fn write(&self, chat: &Value) -> std::io::Result<()> {
        let id = chat["id"].as_str().unwrap_or_default();
        let tmp = self.dir.join(format!("{id}.json.tmp"));
        fs::write(&tmp, serde_json::to_vec(chat)?)?;
        fs::rename(&tmp, self.file(id))
    }

    pub fn list(&self) -> Vec<Value> {
        let mut out: Vec<Value> = fs::read_dir(&self.dir)
            .into_iter()
            .flatten()
            .flatten()
            .filter_map(|e| {
                let name = e.file_name().into_string().ok()?;
                let id = name.strip_suffix(".json")?;
                self.read(id).map(|c| summary(&c))
            })
            .collect();
        out.sort_by(|a, b| b["updated"].as_u64().cmp(&a["updated"].as_u64()));
        out
    }

    fn prune(&self) {
        for c in self.list().iter().skip(MAX_CHATS) {
            if let Some(id) = c["id"].as_str() {
                let _ = fs::remove_file(self.file(id));
            }
        }
    }

    /// Replies containing an error map to HTTP 400 in the route handler.
    pub fn handle(&self, b: &Value) -> Value {
        let id = b.get("id").and_then(Value::as_str).filter(|s| valid_id(s));
        match b.get("action").and_then(Value::as_str).unwrap_or("") {
            "list" => json!({ "chats": self.list() }),
            "get" => match id.and_then(|i| self.read(i)) {
                Some(c) => json!({ "chat": c }),
                None => err("Chat not found."),
            },
            "save" => {
                let messages = clean(b.get("messages"));
                if messages.is_empty() {
                    return err("Nothing to save.");
                }
                let old = id.and_then(|i| self.read(i));
                let renamed = old.as_ref().and_then(|o| o["renamed"].as_bool()).unwrap_or(false);
                let t = now();
                let model = match b.get("model").and_then(Value::as_str) {
                    Some(m) => cut(m, 120),
                    None => old.as_ref().and_then(|o| o["model"].as_str()).unwrap_or("").to_string(),
                };
                let mut chat = Map::new();
                chat.insert("id".into(), old.as_ref().map(|o| o["id"].clone()).unwrap_or_else(|| new_id().into()));
                chat.insert("title".into(), if renamed { old.as_ref().unwrap()["title"].clone() } else { title_of(&messages).into() });
                chat.insert("renamed".into(), renamed.into());
                chat.insert("model".into(), model.into());
                chat.insert("created".into(), old.as_ref().and_then(|o| o["created"].as_u64()).unwrap_or(t).into());
                chat.insert("updated".into(), t.into());
                chat.insert("messages".into(), messages.into());
                let chat = Value::Object(chat);
                if self.write(&chat).is_err() {
                    return err("Could not save the chat.");
                }
                if old.is_none() {
                    self.prune();
                }
                json!({ "chat": summary(&chat) })
            }
            "rename" => {
                let Some(mut c) = id.and_then(|i| self.read(i)) else { return err("Chat not found.") };
                let title = cut(&collapse(b.get("title").and_then(Value::as_str).unwrap_or("")), 80);
                if title.is_empty() {
                    return err("Enter a name.");
                }
                c["title"] = title.into();
                c["renamed"] = true.into();
                if self.write(&c).is_err() {
                    return err("Could not save the chat.");
                }
                json!({ "chat": summary(&c) })
            }
            "delete" => match id.map(|i| fs::remove_file(self.file(i))) {
                Some(Ok(())) => json!({ "ok": true }),
                _ => err("Chat not found."),
            },
            _ => err("Unknown action."),
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn js_string_limits() {
        assert_eq!(cut("A🌙Z", 3), "A🌙");
        assert_eq!(cut("A🌙Z", 2), "A");
        assert_eq!(collapse("\u{feff}Café \n你好\u{85}"), "Café 你好\u{85}");
    }

    #[test]
    fn save_resume_rename_delete() {
        let dir = std::env::temp_dir().join(format!("lh-rs-{}", new_id()));
        let h = History::new(&dir);
        assert_eq!(h.handle(&json!({"action":"list"}))["chats"], json!([]));
        assert!(h.handle(&json!({"action":"save","messages":[]}))["error"].is_string());
        let a = h.handle(&json!({"action":"save","model":"Qwen3-4B","messages":[
            {"role":"user","content":"hello  world"},{"role":"assistant","content":"hi"},{"role":"system","content":"x"}]}))["chat"].clone();
        assert_eq!(a["title"], "hello world");
        assert_eq!(a["count"], 2);
        let id = a["id"].as_str().unwrap();
        assert_eq!(h.handle(&json!({"action":"rename","id":id,"title":"Named"}))["chat"]["title"], "Named");
        h.handle(&json!({"action":"save","id":id,"messages":[{"role":"user","content":"changed"}]}));
        let h = History::new(&dir);
        let c = &h.handle(&json!({"action":"get","id":id}))["chat"];
        assert_eq!(c["title"], "Named");
        assert_eq!(c["model"], "Qwen3-4B");
        assert!(h.handle(&json!({"action":"get","id":"../../etc"}))["error"].is_string());
        assert!(h.handle(&json!({"action":"delete","id":"a/b"}))["error"].is_string());
        assert_eq!(h.handle(&json!({"action":"delete","id":id}))["ok"], true);
        assert_eq!(h.list().len(), 0);
        let _ = fs::remove_dir_all(dir);
    }
}
