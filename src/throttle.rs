use serde::Deserialize;

use crate::app::{number, text, App};
use crate::error::ApiResult;

#[derive(Deserialize)]
struct ReservedRow {}

const RESERVE_SLOT: &str = "INSERT INTO email_throttle (key, window_start, hits) VALUES (?1, ?2, 1) \
ON CONFLICT(key) DO UPDATE SET \
window_start = CASE WHEN email_throttle.window_start <= ?3 THEN ?2 ELSE email_throttle.window_start END, \
hits = CASE WHEN email_throttle.window_start <= ?3 THEN 1 ELSE email_throttle.hits + 1 END \
WHERE email_throttle.window_start <= ?3 OR email_throttle.hits < ?4 \
RETURNING 1 AS reserved";

pub async fn reserve(app: &App<'_>, key: &str, window_ms: i64, max_hits: i64) -> ApiResult<bool> {
    Ok(app
        .first::<ReservedRow>(
            RESERVE_SLOT,
            &[
                text(key),
                number(app.now),
                number(app.now - window_ms),
                number(max_hits),
            ],
        )
        .await?
        .is_some())
}

pub async fn release(app: &App<'_>, key: &str) -> ApiResult<()> {
    app.run(
        "DELETE FROM email_throttle WHERE key = ? AND window_start = ?",
        &[text(key), number(app.now)],
    )
    .await
}
