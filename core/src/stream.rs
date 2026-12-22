//! Transport for Local, Codex and Claude model requests. Never follow redirects,
//! use a system proxy, resolve arbitrary names, or relay the sidecar key.
use axum::{
    body::Body,
    extract::Request,
    http::{Method, StatusCode, Uri},
    response::{IntoResponse, Response},
};
use hyper::client::conn::http1;
use hyper_util::rt::TokioIo;
use std::time::Duration;
use tokio::{net::TcpStream, time::timeout};

fn allowed(method: &Method, uri: &Uri) -> bool {
    if uri.scheme_str() != Some("http") || uri.authority().is_none_or(|a| a.as_str().contains('@'))
    {
        return false;
    }
    if !matches!(uri.host(), Some("127.0.0.1" | "[::1]" | "localhost")) {
        return false;
    }
    let path = uri.path().trim_end_matches('/');
    match *method {
        Method::GET => path == "/v1/models",
        Method::POST => matches!(
            path,
            "/v1/chat/completions"
                | "/v1/messages"
                | "/v1/messages/count_tokens"
                | "/v1/responses"
                | "/v1/responses/compact"
        ),
        _ => false,
    }
}

fn failed(reason: &'static str) -> Response {
    (
        StatusCode::BAD_GATEWAY,
        [("x-model-error", reason)],
        "Local model unavailable",
    )
        .into_response()
}

pub async fn relay(req: Request) -> Response {
    let Some(uri) = req
        .headers()
        .get("x-model-url")
        .and_then(|v| v.to_str().ok())
        .and_then(|s| s.parse::<Uri>().ok())
        .filter(|v| allowed(req.method(), v))
    else {
        return StatusCode::BAD_REQUEST.into_response();
    };
    let port = uri.port_u16().unwrap_or(80);
    let connect = async {
        match uri.host() {
            Some("[::1]") => TcpStream::connect(("::1", port)).await,
            Some("localhost") => match TcpStream::connect(("127.0.0.1", port)).await {
                Ok(s) => Ok(s),
                Err(_) => TcpStream::connect(("::1", port)).await,
            },
            _ => TcpStream::connect(("127.0.0.1", port)).await,
        }
    };
    let stream = match timeout(Duration::from_secs(6), connect).await {
        Ok(Ok(s)) => s,
        Ok(Err(e)) if e.kind() == std::io::ErrorKind::ConnectionRefused => {
            return failed("refused")
        }
        _ => return failed("connect"),
    };
    let mut builder = Request::builder()
        .method(req.method())
        .uri(uri.path_and_query().unwrap().as_str())
        .header("host", uri.authority().unwrap().as_str())
        .header("connection", "close");
    for h in [
        "accept",
        "content-type",
        "content-length",
        "authorization",
        "anthropic-version",
        "anthropic-beta",
    ] {
        if let Some(v) = req.headers().get(h) {
            builder = builder.header(h, v);
        }
    }
    let Ok(request) = builder.body(req.into_body()) else {
        return StatusCode::BAD_REQUEST.into_response();
    };
    let Ok((mut tx, conn)) = http1::handshake(TokioIo::new(stream)).await else {
        return failed("handshake");
    };
    tokio::spawn(conn);
    let Ok(Ok(upstream)) = timeout(Duration::from_secs(300), tx.send_request(request)).await else {
        return failed("request");
    };
    let mut reply = Response::builder()
        .status(upstream.status())
        .header("cache-control", "no-store")
        .header("x-model-response", "1");
    if let Some(v) = upstream.headers().get("content-type") {
        reply = reply.header("content-type", v);
    }
    reply.body(Body::new(upstream.into_body())).unwrap()
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn loopback_only() {
        for s in [
            "http://127.0.0.1:1234",
            "http://[::1]:8000",
            "http://localhost",
        ] {
            assert!(allowed(
                &Method::GET,
                &format!("{s}/v1/models").parse().unwrap()
            ));
            assert!(allowed(
                &Method::POST,
                &format!("{s}/v1/messages?beta=true").parse().unwrap()
            ));
        }
        for s in [
            "http://localhost.test/v1/models",
            "http://localhost@127.0.0.1/v1/models",
            "http://127.0.0.1/local-history",
            "https://localhost/v1/models",
            "http://127.0.0.1/v1/chat/completions",
        ] {
            assert!(!allowed(&Method::GET, &s.parse().unwrap()));
        }
    }
}
