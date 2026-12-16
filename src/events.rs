use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use wasm_bindgen::JsValue;
use worker::{Request, Response};

use crate::app::{nullable_number, nullable_text, number, read_json, text, App};
use crate::auth::{require_account, Account};
use crate::email::display_name_from_email;
use crate::error::{json_response, ApiError, ApiResult};
use crate::event_rules::{patched_columns, Column, EventDraft, ValidEvent};
use crate::push::notify_family;
use crate::summary::{Action, EventFacts};
use crate::tokens::random_id;

const DEFAULT_LIMIT: i64 = 100;
const MAX_LIMIT: i64 = 200;
const EVENT_SELECT: &str = "SELECT e.id, e.kind, e.subtype, e.started_at, e.ended_at, e.data, e.note, u.name AS author_name, u.email AS author_email, e.created_at, e.updated_at, e.revision FROM events e JOIN users u ON u.id = e.created_by";

#[derive(Deserialize)]
struct IdOnly {}

#[derive(Deserialize)]
struct EventRow {
    id: String,
    kind: String,
    subtype: Option<String>,
    started_at: i64,
    ended_at: Option<i64>,
    data: String,
    note: String,
    author_name: String,
    author_email: String,
    created_at: i64,
    updated_at: i64,
    revision: i64,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct EventView {
    id: String,
    kind: String,
    subtype: Option<String>,
    started_at: i64,
    ended_at: Option<i64>,
    data: Value,
    note: String,
    author_name: String,
    created_at: i64,
    updated_at: i64,
}

impl EventRow {
    fn parsed_data(&self) -> Value {
        serde_json::from_str(&self.data).unwrap_or_else(|_| json!({}))
    }

    fn facts(&self) -> EventFacts {
        EventFacts {
            kind: self.kind.clone(),
            subtype: self.subtype.clone(),
            data: self.parsed_data(),
            note: self.note.clone(),
            duration_ms: self.ended_at.map(|ended_at| ended_at - self.started_at),
        }
    }

    fn draft(&self) -> EventDraft {
        EventDraft {
            kind: self.kind.clone(),
            subtype: self.subtype.clone(),
            started_at: Some(self.started_at),
            ended_at: self.ended_at,
            data: self.parsed_data(),
            note: self.note.clone(),
        }
    }

    fn into_view(self) -> EventView {
        let author_name = if self.author_name.is_empty() {
            display_name_from_email(&self.author_email).to_string()
        } else {
            self.author_name.clone()
        };
        EventView {
            data: self.parsed_data(),
            id: self.id,
            kind: self.kind,
            subtype: self.subtype,
            started_at: self.started_at,
            ended_at: self.ended_at,
            note: self.note,
            author_name,
            created_at: self.created_at,
            updated_at: self.updated_at,
        }
    }
}

fn invalid_event(message: String) -> ApiError {
    ApiError::bad_request("invalid_event", message)
}

fn validate_draft(draft: EventDraft, now: i64) -> ApiResult<ValidEvent> {
    draft.validate(now).map_err(invalid_event)
}

fn query_number(app: &App<'_>, name: &str) -> ApiResult<Option<i64>> {
    app.url
        .query_pairs()
        .find(|(key, _)| key == name)
        .map(|(_, value)| {
            value.parse::<i64>().map_err(|_| {
                ApiError::bad_request("invalid_query", format!("{name} must be an integer"))
            })
        })
        .transpose()
}

fn query_text(app: &App<'_>, name: &str) -> Option<String> {
    app.url
        .query_pairs()
        .find(|(key, value)| key == name && !value.is_empty())
        .map(|(_, value)| value.into_owned())
}

async fn find_event(app: &App<'_>, family_id: &str, id: &str) -> ApiResult<Option<EventRow>> {
    app.first::<EventRow>(
        &format!("{EVENT_SELECT} WHERE e.family_id = ? AND e.id = ?"),
        &[text(family_id), text(id)],
    )
    .await
}

async fn existing_event(app: &App<'_>, family_id: &str, id: &str) -> ApiResult<EventRow> {
    find_event(app, family_id, id)
        .await?
        .ok_or_else(ApiError::not_found)
}

pub async fn list(app: &App<'_>) -> ApiResult<Response> {
    let account = require_account(app).await?;
    let mut sql = format!("{EVENT_SELECT} WHERE e.family_id = ?");
    let mut params = vec![text(&account.family_id)];
    for (parameter, condition) in [("from", "e.started_at >= ?"), ("to", "e.started_at <= ?")] {
        if let Some(value) = query_number(app, parameter)? {
            sql.push_str(&format!(" AND {condition}"));
            params.push(number(value));
        }
    }
    if let Some(before) = query_number(app, "before")? {
        match query_text(app, "beforeId") {
            Some(before_id) => {
                sql.push_str(" AND (e.started_at < ? OR (e.started_at = ? AND e.id < ?))");
                params.extend([number(before), number(before), text(&before_id)]);
            }
            None => {
                sql.push_str(" AND e.started_at < ?");
                params.push(number(before));
            }
        }
    }
    let limit = query_number(app, "limit")?
        .unwrap_or(DEFAULT_LIMIT)
        .clamp(1, MAX_LIMIT);
    sql.push_str(" ORDER BY e.started_at DESC, e.id DESC LIMIT ?");
    params.push(number(limit));
    events_response(app.all::<EventRow>(&sql, &params).await?)
}

pub async fn active(app: &App<'_>) -> ApiResult<Response> {
    let account = require_account(app).await?;
    let rows = app
        .all::<EventRow>(
            &format!("{EVENT_SELECT} WHERE e.family_id = ? AND e.ended_at IS NULL ORDER BY e.started_at DESC"),
            &[text(&account.family_id)],
        )
        .await?;
    events_response(rows)
}

fn events_response(rows: Vec<EventRow>) -> ApiResult<Response> {
    let events: Vec<EventView> = rows.into_iter().map(EventRow::into_view).collect();
    Ok(json_response(200, &json!({ "events": events }))?)
}

fn column_value(column: Column, event: &ValidEvent) -> JsValue {
    match column {
        Column::Kind => text(&event.kind),
        Column::Subtype => nullable_text(event.subtype.as_deref()),
        Column::Data => text(&event.data.to_string()),
        Column::StartedAt => number(event.started_at),
        Column::EndedAt => nullable_number(event.ended_at),
        Column::Note => text(&event.note),
    }
}

pub async fn create(app: &App<'_>, request: &mut Request) -> ApiResult<Response> {
    let account = require_account(app).await?;
    let mut draft = EventDraft::default();
    draft
        .apply_patch(&read_json(request).await?)
        .map_err(invalid_event)?;
    let event = validate_draft(draft, app.now)?;

    let id = random_id();
    app.run(
        "INSERT INTO events (id, family_id, kind, subtype, started_at, ended_at, data, note, created_by, device_id, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
        &[
            text(&id),
            text(&account.family_id),
            column_value(Column::Kind, &event),
            column_value(Column::Subtype, &event),
            column_value(Column::StartedAt, &event),
            column_value(Column::EndedAt, &event),
            column_value(Column::Data, &event),
            column_value(Column::Note, &event),
            text(&account.user_id),
            text(&app.device_id),
            number(app.now),
            number(app.now),
        ],
    )
    .await?;

    let created = existing_event(app, &account.family_id, &id).await?;
    announce(app, &account, &created, Action::Added);
    Ok(json_response(201, &created.into_view())?)
}

pub async fn update(app: &App<'_>, request: &mut Request, id: &str) -> ApiResult<Response> {
    let account = require_account(app).await?;
    let existing = existing_event(app, &account.family_id, id).await?;
    let patch = read_json(request).await?;
    let mut draft = existing.draft();
    draft.apply_patch(&patch).map_err(invalid_event)?;
    let event = validate_draft(draft, app.now)?;

    let columns = patched_columns(&patch);
    let assignments: String = columns
        .iter()
        .map(|column| format!("{} = ?, ", column.sql_name()))
        .collect();
    let mut params: Vec<JsValue> = columns
        .iter()
        .map(|column| column_value(*column, &event))
        .collect();
    params.extend([
        text(&app.device_id),
        number(app.now),
        text(id),
        text(&account.family_id),
        number(existing.revision),
    ]);
    let applied = app
        .first::<IdOnly>(
            &format!("UPDATE events SET {assignments}device_id = ?, updated_at = ?, revision = revision + 1 WHERE id = ? AND family_id = ? AND revision = ? RETURNING id"),
            &params,
        )
        .await?;
    if applied.is_none() {
        existing_event(app, &account.family_id, id).await?;
        return Err(ApiError::new(
            409,
            "conflict",
            "the event was modified by someone else, reload and retry",
        ));
    }

    let updated = existing_event(app, &account.family_id, id).await?;
    announce(app, &account, &updated, Action::Updated);
    Ok(json_response(200, &updated.into_view())?)
}

pub async fn delete(app: &App<'_>, id: &str) -> ApiResult<Response> {
    let account = require_account(app).await?;
    let existing = existing_event(app, &account.family_id, id).await?;
    app.run(
        "DELETE FROM events WHERE id = ? AND family_id = ?",
        &[text(id), text(&account.family_id)],
    )
    .await?;
    announce(app, &account, &existing, Action::Deleted);
    Ok(json_response(200, &json!({ "ok": true }))?)
}

fn announce(app: &App<'_>, account: &Account, event: &EventRow, action: Action) {
    notify_family(app, account, &event.id, action, event.facts());
}
