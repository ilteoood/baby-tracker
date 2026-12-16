mod app;
mod auth;
mod email;
mod error;
mod event_rules;
mod events;
mod family;
mod push;
mod summary;
mod throttle;
mod tokens;

use serde_json::json;
use worker::{event, Context, Env, Method, Request, Response, Result};

use app::App;
use error::{json_response, ApiError, ApiResult};

async fn route(app: &App<'_>, request: &mut Request) -> ApiResult<Response> {
    let path = app.url.path().to_string();
    let segments: Vec<&str> = path
        .trim_start_matches("/api/")
        .trim_end_matches('/')
        .split('/')
        .collect();
    match (request.method(), segments.as_slice()) {
        (Method::Get, ["health"]) => Ok(json_response(200, &json!({ "ok": true }))?),
        (Method::Get, ["config"]) => Ok(json_response(
            200,
            &json!({
                "appName": "Aurora",
                "vapidPublicKey": app.setting("VAPID_PUBLIC_KEY").unwrap_or_default(),
                "devMode": app.is_dev_mode(),
            }),
        )?),
        (Method::Post, ["auth", "request"]) => auth::request_login(app, request).await,
        (Method::Get, ["auth", "verify"]) => auth::verify(app).await,
        (Method::Post, ["auth", "logout"]) => auth::logout(app).await,
        (Method::Get, ["me"]) => family::me(app).await,
        (Method::Patch, ["me"]) => family::update_me(app, request).await,
        (Method::Put, ["family", "baby"]) => family::update_baby(app, request).await,
        (Method::Post, ["family", "invite"]) => family::invite(app, request).await,
        (Method::Get, ["events"]) => events::list(app).await,
        (Method::Get, ["events", "active"]) => events::active(app).await,
        (Method::Post, ["events"]) => events::create(app, request).await,
        (Method::Patch, ["events", id]) => events::update(app, request, id).await,
        (Method::Delete, ["events", id]) => events::delete(app, id).await,
        (Method::Post, ["push", "subscribe"]) => push::subscribe(app, request).await,
        (Method::Delete, ["push", "subscribe"]) => push::unsubscribe(app, request).await,
        _ => Err(ApiError::not_found()),
    }
}

#[event(fetch)]
async fn fetch(mut request: Request, env: Env, ctx: Context) -> Result<Response> {
    let app = App::new(&request, env, &ctx)?;
    match route(&app, &mut request).await {
        Ok(response) => Ok(response),
        Err(error) => error.into_response(),
    }
}
