//! Device policy is evaluated against the active engine's device list.
use axum::Json;
use serde::Deserialize;
use serde_json::{json, Value};

#[derive(Deserialize)]
pub struct Request {
    mode: String,
    ids: Vec<String>,
    devices: Vec<Value>,
}

fn plan(p: Request) -> Value {
    let selected = match p.mode.as_str() {
        "connection" => return json!({"managed":false,"devices":[]}),
        "cpu" => vec![],
        "auto" => p.devices,
        "manual" => {
            let devices: Vec<_> = p
                .devices
                .into_iter()
                .filter(|d| p.ids.iter().any(|id| d["id"].as_str() == Some(id.as_str())))
                .collect();
            if devices.is_empty() || devices.len() != p.ids.len() {
                return json!({"error":"Selected GPU unavailable. Choose another device or CPU only."});
            }
            devices
        }
        _ => return json!({"error":"Unknown inference mode."}),
    };
    json!({"managed":true,"devices":selected})
}
pub async fn handle(Json(req): Json<Request>) -> Json<Value> {
    Json(plan(req))
}
#[test]
fn device_selection() {
    let choose = |mode: &str, id: &str| {
        plan(Request {
            mode: mode.into(),
            ids: vec![id.into()],
            devices: vec![json!({"id":"CUDA0"}), json!({"id":"CUDA1"})],
        })
    };
    assert_eq!(choose("connection", "")["managed"], false);
    assert_eq!(choose("cpu", "")["devices"], json!([]));
    assert_eq!(
        choose("manual", "CUDA1")["devices"],
        json!([{"id":"CUDA1"}])
    );
    assert!(choose("manual", "CUDA2")["error"].is_string());
    assert_eq!(choose("auto", "")["devices"].as_array().unwrap().len(), 2);
}
