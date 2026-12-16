use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use worker::{Request, Response};

use crate::app::{nullable_text, read_json, text, App};
use crate::auth::{
    deliver_magic_link, ok_with_dev_link, parse_email_body, require_account, Account,
};
use crate::error::{json_response, ApiError, ApiResult};

const MAX_NAME_LENGTH: usize = 60;

#[derive(Deserialize, Serialize)]
struct Member {
    id: String,
    email: String,
    name: String,
}

#[derive(Deserialize)]
struct FamilyRow {
    baby_name: String,
    birth_date: Option<String>,
}

#[derive(Deserialize)]
struct InviteRow {
    email: String,
}

#[derive(Deserialize)]
struct FoundRow {}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct FamilyView {
    baby_name: String,
    birth_date: Option<String>,
    members: Vec<Member>,
    invites: Vec<String>,
}

async fn family_view(app: &App<'_>, family_id: &str) -> ApiResult<FamilyView> {
    let family = app
        .first::<FamilyRow>(
            "SELECT baby_name, birth_date FROM families WHERE id = ?",
            &[text(family_id)],
        )
        .await?
        .ok_or_else(ApiError::not_found)?;
    let members = app
        .all::<Member>(
            "SELECT id, email, name FROM users WHERE family_id = ? ORDER BY created_at, email",
            &[text(family_id)],
        )
        .await?;
    let invites = app
        .all::<InviteRow>(
            "SELECT email FROM invites WHERE family_id = ? ORDER BY created_at, email",
            &[text(family_id)],
        )
        .await?
        .into_iter()
        .map(|invite| invite.email)
        .collect();
    Ok(FamilyView {
        baby_name: family.baby_name,
        birth_date: family.birth_date,
        members,
        invites,
    })
}

fn user_json(account: &Account) -> Value {
    json!({ "id": account.user_id, "email": account.email, "name": account.name })
}

fn bounded_name(value: &Value, field: &str, allow_empty: bool) -> ApiResult<String> {
    let name = value.get(field).and_then(Value::as_str).map(str::trim);
    match name {
        Some(name)
            if name.chars().count() <= MAX_NAME_LENGTH && (allow_empty || !name.is_empty()) =>
        {
            Ok(name.to_string())
        }
        _ => Err(ApiError::bad_request(
            "invalid_name",
            format!("{field} must be a string of at most {MAX_NAME_LENGTH} characters"),
        )),
    }
}

pub fn parse_birth_date(value: &Value) -> ApiResult<Option<String>> {
    let raw = match value.get("birthDate") {
        None | Some(Value::Null) => return Ok(None),
        Some(Value::String(raw)) => raw.trim(),
        Some(_) => return Err(invalid_birth_date()),
    };
    if raw.is_empty() {
        return Ok(None);
    }
    let [year, month, day] = raw
        .split('-')
        .map(|part| part.parse::<u32>().ok())
        .collect::<Option<Vec<_>>>()
        .and_then(|parts| <[u32; 3]>::try_from(parts).ok())
        .ok_or_else(invalid_birth_date)?;
    let shape_is_valid = raw.len() == 10 && raw.as_bytes()[4] == b'-' && raw.as_bytes()[7] == b'-';
    let days_in_month = match month {
        1 | 3 | 5 | 7 | 8 | 10 | 12 => 31,
        4 | 6 | 9 | 11 => 30,
        2 if year % 4 == 0 && (year % 100 != 0 || year % 400 == 0) => 29,
        2 => 28,
        _ => 0,
    };
    if shape_is_valid && year >= 1900 && day >= 1 && day <= days_in_month {
        Ok(Some(raw.to_string()))
    } else {
        Err(invalid_birth_date())
    }
}

fn invalid_birth_date() -> ApiError {
    ApiError::bad_request(
        "invalid_birth_date",
        "birthDate must be a valid YYYY-MM-DD date",
    )
}

pub async fn me(app: &App<'_>) -> ApiResult<Response> {
    let account = require_account(app).await?;
    let family = family_view(app, &account.family_id).await?;
    Ok(json_response(
        200,
        &json!({ "user": user_json(&account), "family": family }),
    )?)
}

pub async fn update_me(app: &App<'_>, request: &mut Request) -> ApiResult<Response> {
    let mut account = require_account(app).await?;
    account.name = bounded_name(&read_json(request).await?, "name", true)?;
    app.run(
        "UPDATE users SET name = ? WHERE id = ?",
        &[text(&account.name), text(&account.user_id)],
    )
    .await?;
    Ok(json_response(200, &json!({ "user": user_json(&account) }))?)
}

pub async fn update_baby(app: &App<'_>, request: &mut Request) -> ApiResult<Response> {
    let account = require_account(app).await?;
    let body = read_json(request).await?;
    let baby_name = bounded_name(&body, "name", false)?;
    let birth_date = parse_birth_date(&body)?;
    app.run(
        "UPDATE families SET baby_name = ?, birth_date = ? WHERE id = ?",
        &[
            text(&baby_name),
            nullable_text(birth_date.as_deref()),
            text(&account.family_id),
        ],
    )
    .await?;
    let family = family_view(app, &account.family_id).await?;
    Ok(json_response(200, &json!({ "family": family }))?)
}

pub async fn invite(app: &App<'_>, request: &mut Request) -> ApiResult<Response> {
    let account = require_account(app).await?;
    let email = parse_email_body(&read_json(request).await?)?;
    let already_member = app
        .first::<FoundRow>(
            "SELECT 1 AS found FROM users WHERE email = ?",
            &[text(&email)],
        )
        .await?
        .is_some();
    if already_member {
        return Err(ApiError::new(
            409,
            "already_member",
            "this email is already a member",
        ));
    }
    app.run(
        "INSERT INTO invites (family_id, email, created_at) VALUES (?, ?, ?) ON CONFLICT(family_id, email) DO UPDATE SET created_at = excluded.created_at",
        &[text(&account.family_id), text(&email), crate::app::number(app.now)],
    )
    .await?;
    Ok(ok_with_dev_link(deliver_magic_link(app, &email).await?)?)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn birth(value: Value) -> ApiResult<Option<String>> {
        parse_birth_date(&json!({ "birthDate": value }))
    }

    #[test]
    fn accepts_valid_and_empty_birth_dates() {
        assert_eq!(
            birth(json!("2026-03-05")).unwrap(),
            Some("2026-03-05".into())
        );
        assert_eq!(
            birth(json!("2024-02-29")).unwrap(),
            Some("2024-02-29".into())
        );
        assert_eq!(birth(Value::Null).unwrap(), None);
        assert_eq!(birth(json!("")).unwrap(), None);
        assert_eq!(parse_birth_date(&json!({})).unwrap(), None);
    }

    #[test]
    fn rejects_invalid_birth_dates() {
        for value in [
            json!("2026-13-01"),
            json!("2026-02-30"),
            json!("2025-02-29"),
            json!("26-03-05"),
            json!("2026-3-5"),
            json!("yesterday"),
            json!(20260305),
        ] {
            assert!(birth(value.clone()).is_err(), "{value}");
        }
    }

    #[test]
    fn bounds_names() {
        assert_eq!(
            bounded_name(&json!({"name": " Ada "}), "name", false).unwrap(),
            "Ada"
        );
        assert!(bounded_name(&json!({"name": "  "}), "name", false).is_err());
        assert!(bounded_name(&json!({"name": "  "}), "name", true).is_ok());
        assert!(bounded_name(&json!({"name": "x".repeat(61)}), "name", true).is_err());
        assert!(bounded_name(&json!({}), "name", true).is_err());
    }
}
