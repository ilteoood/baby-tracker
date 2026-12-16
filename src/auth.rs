use serde::Deserialize;
use serde_json::{json, Value};
use worker::{console_error, Request, Response};

use crate::app::{number, read_json, text, App};
use crate::email::{normalize_email, send_magic_link};
use crate::error::{json_response, ApiError, ApiResult};
use crate::throttle::{release, reserve};
use crate::tokens::{hash_token, random_id, random_token};

const SESSION_COOKIE: &str = "aurora_session";
const MAGIC_LINK_TTL_MS: i64 = 15 * 60 * 1000;
const RESEND_COOLDOWN_MS: i64 = 60 * 1000;
const THROTTLE_RETENTION_MS: i64 = 60 * 60 * 1000;
const CLIENT_WINDOW_MS: i64 = 10 * 60 * 1000;
const CLIENT_MAX_REQUESTS: i64 = 10;
const SESSION_TTL_SECONDS: i64 = 365 * 24 * 60 * 60;

#[derive(Deserialize)]
pub struct Account {
    pub user_id: String,
    pub family_id: String,
    pub email: String,
    pub name: String,
}

#[derive(Deserialize)]
struct IdRow {
    id: String,
}

#[derive(Deserialize)]
struct FamilyRow {
    family_id: String,
}

#[derive(Deserialize)]
struct EmailRow {
    email: String,
}

#[derive(Deserialize)]
struct FoundRow {}

pub fn parse_email_body(body: &Value) -> ApiResult<String> {
    let raw = body
        .get("email")
        .and_then(Value::as_str)
        .unwrap_or_default();
    normalize_email(raw)
        .ok_or_else(|| ApiError::bad_request("invalid_email", "a valid email is required"))
}

fn redirect(location: &str, cookie: Option<String>) -> ApiResult<Response> {
    let mut response = Response::empty()?.with_status(302);
    let headers = response.headers_mut();
    headers.set("Location", location)?;
    headers.set("Cache-Control", "no-store")?;
    if let Some(cookie) = cookie {
        headers.append("Set-Cookie", &cookie)?;
    }
    Ok(response)
}

fn session_cookie(app: &App, token: &str, max_age: i64) -> String {
    let secure = if app.is_secure() { "; Secure" } else { "" };
    format!("{SESSION_COOKIE}={token}; Path=/; HttpOnly; SameSite=Lax; Max-Age={max_age}{secure}")
}

fn session_token(app: &App) -> Option<String> {
    app.cookie_header
        .as_deref()?
        .split(';')
        .filter_map(|pair| pair.trim().split_once('='))
        .find(|(name, _)| *name == SESSION_COOKIE)
        .map(|(_, value)| value.to_string())
        .filter(|value| !value.is_empty())
}

pub async fn require_account(app: &App<'_>) -> ApiResult<Account> {
    let token = session_token(app).ok_or_else(ApiError::unauthorized)?;
    app.first::<Account>(
        "SELECT u.id AS user_id, u.family_id, u.email, u.name FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.token_hash = ? AND s.expires_at > ?",
        &[text(&hash_token(&token)), number(app.now)],
    )
    .await?
    .ok_or_else(ApiError::unauthorized)
}

async fn family_exists(app: &App<'_>) -> ApiResult<bool> {
    Ok(app
        .first::<IdRow>("SELECT id FROM families LIMIT 1", &[])
        .await?
        .is_some())
}

async fn may_join(app: &App<'_>, email: &str) -> ApiResult<bool> {
    Ok(app
        .first::<FoundRow>(
            "SELECT 1 AS found FROM users WHERE email = ? UNION ALL SELECT 1 FROM invites WHERE email = ? LIMIT 1",
            &[text(email), text(email)],
        )
        .await?
        .is_some())
}

async fn issue_magic_link(app: &App<'_>, email: &str) -> ApiResult<String> {
    let token = random_token();
    app.batch(vec![
        app.statement(
            "DELETE FROM magic_links WHERE expires_at < ?",
            &[number(app.now)],
        )?,
        app.statement(
            "DELETE FROM sessions WHERE expires_at < ?",
            &[number(app.now)],
        )?,
        app.statement(
            "DELETE FROM email_throttle WHERE window_start < ?",
            &[number(app.now - THROTTLE_RETENTION_MS)],
        )?,
        app.statement(
            "INSERT INTO magic_links (token_hash, email, created_at, expires_at) VALUES (?, ?, ?, ?)",
            &[
                text(&hash_token(&token)),
                text(email),
                number(app.now),
                number(app.now + MAGIC_LINK_TTL_MS),
            ],
        )?,
    ])
    .await?;
    Ok(format!("{}/api/auth/verify?token={token}", app.origin()))
}

pub async fn deliver_magic_link(app: &App<'_>, email: &str) -> ApiResult<Option<String>> {
    if app.is_dev_mode() {
        return Ok(Some(issue_magic_link(app, email).await?));
    }
    let cooldown_key = format!("email:{email}");
    if !reserve(app, &cooldown_key, RESEND_COOLDOWN_MS, 1).await? {
        return Ok(None);
    }
    let result = send_issued_link(app, email).await;
    if result.is_err() {
        release(app, &cooldown_key).await?;
    }
    result.map(|()| None)
}

async fn send_issued_link(app: &App<'_>, email: &str) -> ApiResult<()> {
    let link = issue_magic_link(app, email).await?;
    let (api_key, mail_from) = (app.setting("BREVO_API_KEY"), app.setting("MAIL_FROM"));
    let (Some(api_key), Some(mail_from)) = (api_key, mail_from) else {
        console_error!("BREVO_API_KEY or MAIL_FROM is not configured");
        return Err(email_failed());
    };
    send_magic_link(&api_key, &mail_from, email, &link)
        .await
        .map_err(|error| {
            console_error!("magic link email failed: {error}");
            email_failed()
        })
}

fn email_failed() -> ApiError {
    ApiError::new(502, "email_failed", "unable to send the email")
}

pub fn ok_with_dev_link(dev_link: Option<String>) -> worker::Result<Response> {
    match dev_link {
        Some(link) => json_response(200, &json!({ "ok": true, "devLink": link })),
        None => json_response(200, &json!({ "ok": true })),
    }
}

async fn client_within_limit(app: &App<'_>) -> ApiResult<bool> {
    match (&app.client_ip, app.is_dev_mode()) {
        (Some(ip), false) => {
            reserve(
                app,
                &format!("ip:{ip}"),
                CLIENT_WINDOW_MS,
                CLIENT_MAX_REQUESTS,
            )
            .await
        }
        _ => Ok(true),
    }
}

pub async fn request_login(app: &App<'_>, request: &mut Request) -> ApiResult<Response> {
    let email = parse_email_body(&read_json(request).await?)?;
    if !client_within_limit(app).await? {
        return Err(ApiError::new(
            429,
            "rate_limited",
            "too many requests, try again later",
        ));
    }
    if family_exists(app).await? && !may_join(app, &email).await? {
        return Err(ApiError::new(
            403,
            "not_invited",
            "this email has not been invited",
        ));
    }
    Ok(ok_with_dev_link(deliver_magic_link(app, &email).await?)?)
}

async fn claim_magic_link(app: &App<'_>, token: &str) -> ApiResult<Option<String>> {
    Ok(app
        .first::<EmailRow>(
            "UPDATE magic_links SET used_at = ? WHERE token_hash = ? AND used_at IS NULL AND expires_at > ? RETURNING email",
            &[number(app.now), text(&hash_token(token)), number(app.now)],
        )
        .await?
        .map(|row| row.email))
}

async fn find_user_id(app: &App<'_>, email: &str) -> ApiResult<Option<String>> {
    Ok(app
        .first::<IdRow>("SELECT id FROM users WHERE email = ?", &[text(email)])
        .await?
        .map(|user| user.id))
}

async fn find_or_create_user(app: &App<'_>, email: &str) -> ApiResult<Option<String>> {
    if let Some(user_id) = find_user_id(app, email).await? {
        return Ok(Some(user_id));
    }
    let user_id = random_id();
    let invited_family = app
        .first::<FamilyRow>(
            "SELECT family_id FROM invites WHERE email = ? ORDER BY created_at LIMIT 1",
            &[text(email)],
        )
        .await?;
    match invited_family {
        Some(invite) => {
            app.batch(vec![
                app.statement(
                    "INSERT OR IGNORE INTO users (id, family_id, email, name, created_at) VALUES (?, ?, ?, '', ?)",
                    &[text(&user_id), text(&invite.family_id), text(email), number(app.now)],
                )?,
                app.statement("DELETE FROM invites WHERE email = ?", &[text(email)])?,
            ])
            .await?;
        }
        None if family_exists(app).await? => return Ok(None),
        None => {
            app.batch(vec![
                app.statement(
                    "INSERT OR IGNORE INTO families (id, baby_name, birth_date, created_at) VALUES (?, '', NULL, ?)",
                    &[text(&random_id()), number(app.now)],
                )?,
                app.statement(
                    "INSERT OR IGNORE INTO users (id, family_id, email, name, created_at) SELECT ?, id, ?, '', ? FROM families WHERE NOT EXISTS (SELECT 1 FROM users)",
                    &[text(&user_id), text(email), number(app.now)],
                )?,
            ])
            .await?;
        }
    }
    find_user_id(app, email).await
}

pub async fn verify(app: &App<'_>) -> ApiResult<Response> {
    let token = app
        .url
        .query_pairs()
        .find(|(name, _)| name == "token")
        .map(|(_, value)| value.into_owned());
    let Some(token) = token else {
        return redirect("/?auth_error=invalid", None);
    };
    let Some(email) = claim_magic_link(app, &token).await? else {
        return redirect("/?auth_error=invalid", None);
    };
    let Some(user_id) = find_or_create_user(app, &email).await? else {
        return redirect("/?auth_error=not_invited", None);
    };

    let session = random_token();
    app.run(
        "INSERT INTO sessions (token_hash, user_id, created_at, expires_at) VALUES (?, ?, ?, ?)",
        &[
            text(&hash_token(&session)),
            text(&user_id),
            number(app.now),
            number(app.now + SESSION_TTL_SECONDS * 1000),
        ],
    )
    .await?;
    redirect(
        "/?welcome=1",
        Some(session_cookie(app, &session, SESSION_TTL_SECONDS)),
    )
}

pub async fn logout(app: &App<'_>) -> ApiResult<Response> {
    if let Some(token) = session_token(app) {
        app.run(
            "DELETE FROM sessions WHERE token_hash = ?",
            &[text(&hash_token(&token))],
        )
        .await?;
    }
    let mut response = json_response(200, &json!({ "ok": true }))?;
    response
        .headers_mut()
        .append("Set-Cookie", &session_cookie(app, "", 0))?;
    Ok(response)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn parses_email_from_body() {
        assert_eq!(
            parse_email_body(&json!({"email": " A@B.it "})).unwrap(),
            "a@b.it"
        );
        assert!(parse_email_body(&json!({"email": 3})).is_err());
        assert!(parse_email_body(&json!({})).is_err());
    }
}
