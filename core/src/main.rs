//! orbitry-core: the Rust half of Orbitry's backend.
//! server.mjs starts it with ORBITRY_CORE_PORT, ORBITRY_CORE_KEY and ORBITRY_LOCAL_CHATS, keeps stdin open,
//! and forwards ported routes here. When server.mjs exits, stdin closes and this process exits too,
//! so it can never be orphaned holding a port.
mod checkpoints;
mod policy;
mod gpu;
mod history;
mod stream;
mod spelling;

use axum::{
    extract::{Request, State},
    http::StatusCode,
    middleware::{self, Next},
    response::{IntoResponse, Response},
    routing::{get, post},
    Json, Router,
};
use serde_json::{json, Value};
use std::sync::{Arc, Mutex};

struct App {
    key: String,
    history: Mutex<history::History>,
}
type Shared = Arc<App>;

fn reply(v: Value) -> Response {
    let code = if v.get("error").is_some() { StatusCode::BAD_REQUEST } else { StatusCode::OK };
    (code, Json(v)).into_response()
}

async fn auth(State(app): State<Shared>, req: Request, next: Next) -> Response {
    let ok = req.headers().get("x-core-key").and_then(|v| v.to_str().ok()) == Some(app.key.as_str());
    if ok { next.run(req).await } else { StatusCode::FORBIDDEN.into_response() }
}

async fn local_history(State(app): State<Shared>, Json(b): Json<Value>) -> Response {
    // File work is blocking; one at a time so a new chat's first save creates exactly one file.
    // A panic in one request must not poison the lock and break Local history until restart.
    let res = tokio::task::spawn_blocking(move || app.history.lock().unwrap_or_else(|e| e.into_inner()).handle(&b)).await;
    reply(res.unwrap_or_else(|_| json!({"error": "Local history failed."})))
}

async fn gpus() -> Response {
    let list = gpu::detect().await;
    let best = gpu::best_engine(&list);
    reply(json!({ "gpus": list, "best": best }))
}

#[tokio::main]
async fn main() {
    let port: u16 = std::env::var("ORBITRY_CORE_PORT").ok().and_then(|p| p.parse().ok()).unwrap_or(47825);
    let key = std::env::var("ORBITRY_CORE_KEY").unwrap_or_default();
    if key.len() < 16 {
        eprintln!("orbitry-core: ORBITRY_CORE_KEY missing");
        std::process::exit(2);
    }
    let chats = std::env::var("ORBITRY_LOCAL_CHATS").unwrap_or_else(|_| "local-chats".into());
    let app: Shared = Arc::new(App { key, history: Mutex::new(history::History::new(chats)) });

    let router = Router::new()
        .route("/health", get(|| async { Json(json!({"ok": true, "version": env!("CARGO_PKG_VERSION")})) }))
        .route("/local-history", post(local_history))
        .route("/spelling", post(spelling::handle))
        .route("/device-plan", post(policy::handle))
        .route("/gpus", post(gpus))
        .route("/checkpoint", post(checkpoints::handle))
        .route("/model", get(stream::relay).post(stream::relay))
        .layer(middleware::from_fn_with_state(app.clone(), auth))
        .with_state(app);

    let listener = match tokio::net::TcpListener::bind(("127.0.0.1", port)).await {
        Ok(l) => l,
        Err(e) => {
            eprintln!("orbitry-core: port {port}: {e}");
            std::process::exit(3);
        }
    };
    println!("orbitry-core ready on {port}");

    // Exit with the parent: stdin EOF means server.mjs is gone.
    tokio::spawn(async {
        use tokio::io::AsyncReadExt;
        let mut buf = [0u8; 64];
        let mut stdin = tokio::io::stdin();
        while matches!(stdin.read(&mut buf).await, Ok(n) if n > 0) {}
        std::process::exit(0);
    });

    axum::serve(listener, router).await.ok();
}
