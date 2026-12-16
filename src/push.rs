use base64::{engine::general_purpose::URL_SAFE_NO_PAD, Engine};
use sad_web_push::{
    request_builder::try_build_request, ContentEncoding, SubscriptionInfo, Urgency,
    VapidSignatureBuilder, WebPushMessageBuilder,
};
use serde::Deserialize;
use serde_json::{json, Value};
use worker::{
    console_error, D1Database, Fetch, Headers, Method, Request, RequestInit, Response, Url,
};

use crate::app::{number, read_json, text, App};
use crate::auth::{require_account, Account};
use crate::email::display_name_from_email;
use crate::error::{json_response, ApiError, ApiResult};
use crate::summary::{push_body, Action, EventFacts, Lang};
use crate::tokens::random_id;

const EXACT_PUSH_HOSTS: [&str; 2] = ["fcm.googleapis.com", "android.googleapis.com"];
const PUSH_HOST_SUFFIXES: [&str; 3] = [
    ".push.apple.com",
    ".push.services.mozilla.com",
    ".notify.windows.com",
];
const GOOGLE_PUSH_HOST_SUFFIX: &str = ".google.com";
const GOOGLE_PUSH_PATH_PREFIX: &str = "/fcm/send/";
const P256DH_LENGTH: usize = 65;
const AUTH_SECRET_LENGTH: usize = 16;
const MAX_ENDPOINT_LENGTH: usize = 2048;
const NOTIFICATION_TTL_SECONDS: u32 = 24 * 60 * 60;
const VAPID_EXPIRY_SECONDS: u64 = 12 * 60 * 60;

pub fn is_allowed_endpoint(endpoint: &str) -> bool {
    let Ok(url) = Url::parse(endpoint) else {
        return false;
    };
    let host_is_allowed = url.host_str().is_some_and(|host| {
        EXACT_PUSH_HOSTS.contains(&host)
            || PUSH_HOST_SUFFIXES
                .iter()
                .any(|suffix| host.ends_with(suffix))
            || (host.ends_with(GOOGLE_PUSH_HOST_SUFFIX)
                && url.path().starts_with(GOOGLE_PUSH_PATH_PREFIX))
    });
    endpoint.len() <= MAX_ENDPOINT_LENGTH
        && url.scheme() == "https"
        && url.username().is_empty()
        && url.password().is_none()
        && url.port().is_none()
        && host_is_allowed
}

fn decodes_to_length(encoded: &str, length: usize) -> bool {
    URL_SAFE_NO_PAD
        .decode(encoded)
        .is_ok_and(|bytes| bytes.len() == length)
}

fn is_uncompressed_p256_point(encoded: &str) -> bool {
    URL_SAFE_NO_PAD.decode(encoded).is_ok_and(|bytes| {
        bytes.len() == P256DH_LENGTH && p256::PublicKey::from_sec1_bytes(&bytes).is_ok()
    })
}

pub struct SubscriptionRequest {
    pub endpoint: String,
    pub p256dh: String,
    pub auth: String,
    pub lang: Lang,
}

pub fn parse_subscription(body: &Value) -> Result<SubscriptionRequest, String> {
    let field = |value: Option<&Value>| {
        value
            .and_then(Value::as_str)
            .unwrap_or_default()
            .to_string()
    };
    let endpoint = field(body.get("endpoint"));
    let p256dh = field(body.pointer("/keys/p256dh"));
    let auth = field(body.pointer("/keys/auth"));
    let lang = Lang::parse(&field(body.get("lang"))).ok_or("lang must be it or en")?;
    if !is_allowed_endpoint(&endpoint) {
        return Err("endpoint is not an allowed push service".to_string());
    }
    if !is_uncompressed_p256_point(&p256dh) || !decodes_to_length(&auth, AUTH_SECRET_LENGTH) {
        return Err("keys are invalid".to_string());
    }
    Ok(SubscriptionRequest {
        endpoint,
        p256dh,
        auth,
        lang,
    })
}

pub async fn subscribe(app: &App<'_>, request: &mut Request) -> ApiResult<Response> {
    let account = require_account(app).await?;
    if app.device_id.is_empty() {
        return Err(ApiError::bad_request(
            "invalid_device",
            "X-Device-Id is required",
        ));
    }
    let subscription = parse_subscription(&read_json(request).await?)
        .map_err(|message| ApiError::bad_request("invalid_subscription", message))?;
    let lang = match subscription.lang {
        Lang::It => "it",
        Lang::En => "en",
    };
    app.run(
        "INSERT INTO push_subscriptions (id, family_id, user_id, device_id, endpoint, p256dh, auth, lang, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?) ON CONFLICT(endpoint) DO UPDATE SET family_id = excluded.family_id, user_id = excluded.user_id, device_id = excluded.device_id, p256dh = excluded.p256dh, auth = excluded.auth, lang = excluded.lang, updated_at = excluded.updated_at",
        &[
            text(&random_id()),
            text(&account.family_id),
            text(&account.user_id),
            text(&app.device_id),
            text(&subscription.endpoint),
            text(&subscription.p256dh),
            text(&subscription.auth),
            text(lang),
            number(app.now),
            number(app.now),
        ],
    )
    .await?;
    Ok(json_response(200, &json!({ "ok": true }))?)
}

pub async fn unsubscribe(app: &App<'_>, request: &mut Request) -> ApiResult<Response> {
    let account = require_account(app).await?;
    let body = read_json(request).await?;
    let endpoint = body
        .get("endpoint")
        .and_then(Value::as_str)
        .unwrap_or_default();
    app.run(
        "DELETE FROM push_subscriptions WHERE endpoint = ? AND user_id = ?",
        &[text(endpoint), text(&account.user_id)],
    )
    .await?;
    Ok(json_response(200, &json!({ "ok": true }))?)
}

#[derive(Deserialize)]
struct StoredSubscription {
    endpoint: String,
    p256dh: String,
    auth: String,
    lang: String,
}

struct Delivery {
    db: D1Database,
    family_id: String,
    excluded_device_id: String,
    actor: String,
    event_id: String,
    action: Action,
    facts: EventFacts,
    vapid_private_key: String,
    vapid_subject: String,
    now_seconds: u64,
}

pub fn notify_family(
    app: &App<'_>,
    account: &Account,
    event_id: &str,
    action: Action,
    facts: EventFacts,
) {
    let (Some(vapid_private_key), Some(_), Some(vapid_subject)) = (
        app.setting("VAPID_PRIVATE_KEY"),
        app.setting("VAPID_PUBLIC_KEY"),
        app.setting("VAPID_SUBJECT"),
    ) else {
        return;
    };
    let Ok(db) = app.env.d1("DB") else {
        return;
    };
    let actor = if account.name.is_empty() {
        display_name_from_email(&account.email).to_string()
    } else {
        account.name.clone()
    };
    let delivery = Delivery {
        db,
        family_id: account.family_id.clone(),
        excluded_device_id: app.device_id.clone(),
        actor,
        event_id: event_id.to_string(),
        action,
        facts,
        vapid_private_key,
        vapid_subject,
        now_seconds: (app.now / 1000) as u64,
    };
    app.ctx.wait_until(async move {
        if let Err(error) = deliver_to_family(delivery).await {
            console_error!("push delivery failed: {error}");
        }
    });
}

async fn deliver_to_family(delivery: Delivery) -> Result<(), String> {
    let subscriptions = delivery
        .db
        .prepare(
            "SELECT endpoint, p256dh, auth, lang FROM push_subscriptions WHERE family_id = ? AND (? = '' OR device_id != ?)",
        )
        .bind(&[
            text(&delivery.family_id),
            text(&delivery.excluded_device_id),
            text(&delivery.excluded_device_id),
        ])
        .map_err(|e| e.to_string())?
        .all()
        .await
        .map_err(|e| e.to_string())?
        .results::<StoredSubscription>()
        .map_err(|e| e.to_string())?;

    for subscription in subscriptions {
        let lang = Lang::from_stored(&subscription.lang);
        let payload = json!({
            "title": "Aurora",
            "body": push_body(&delivery.actor, delivery.action, &delivery.facts, lang),
            "url": "/",
            "tag": format!("event:{}", delivery.event_id),
        })
        .to_string();
        match send_push(&delivery, &subscription, payload.as_bytes()).await {
            Ok(404 | 410) => {
                let removal = delivery
                    .db
                    .prepare("DELETE FROM push_subscriptions WHERE endpoint = ?")
                    .bind(&[text(&subscription.endpoint)])
                    .map_err(|e| e.to_string())?
                    .run()
                    .await;
                if let Err(error) = removal {
                    console_error!("expired subscription cleanup failed: {error}");
                }
            }
            Ok(200..=299) => {}
            Ok(status) => console_error!("push service responded with status {status}"),
            Err(error) => console_error!("push send failed: {error}"),
        }
    }
    Ok(())
}

async fn send_push(
    delivery: &Delivery,
    subscription: &StoredSubscription,
    payload: &[u8],
) -> Result<u16, String> {
    let info = SubscriptionInfo::new(
        subscription.endpoint.as_str(),
        subscription.p256dh.as_str(),
        subscription.auth.as_str(),
    );
    let mut signature = VapidSignatureBuilder::from_base64(&delivery.vapid_private_key, &info)
        .map_err(|e| e.to_string())?;
    signature.add_claim("sub", delivery.vapid_subject.as_str());
    signature.add_claim("exp", delivery.now_seconds + VAPID_EXPIRY_SECONDS);
    let signature = signature.build().map_err(|e| e.to_string())?;

    let mut message = WebPushMessageBuilder::new(&info);
    message.set_payload(ContentEncoding::Aes128Gcm, payload);
    message.set_ttl(NOTIFICATION_TTL_SECONDS);
    message.set_urgency(Urgency::Normal);
    message.set_vapid_signature(signature);
    let http_request = try_build_request::<Vec<u8>>(message.build().map_err(|e| e.to_string())?)
        .map_err(|e| e.to_string())?;

    let headers = Headers::new();
    for (name, value) in http_request.headers() {
        if name.as_str() != "content-length" {
            headers
                .set(name.as_str(), value.to_str().map_err(|e| e.to_string())?)
                .map_err(|e| e.to_string())?;
        }
    }
    let body = js_sys::Uint8Array::from(http_request.body().as_slice());
    let mut init = RequestInit::new();
    init.with_method(Method::Post)
        .with_headers(headers)
        .with_body(Some(body.into()));
    let request = Request::new_with_init(&http_request.uri().to_string(), &init)
        .map_err(|e| e.to_string())?;
    let response = Fetch::Request(request)
        .send()
        .await
        .map_err(|e| e.to_string())?;
    Ok(response.status_code())
}

#[cfg(test)]
mod tests {
    use super::*;

    const VALID_P256DH: &str =
        "BEyN-1WRb9dLp46nzBVocO7F3QSVO68eHsm2zXgI0njRd_SzIMGd9mLy7j6vzWduic-q4U2tpCwlLPrlsOsw7Ls";

    fn key(length: usize) -> String {
        URL_SAFE_NO_PAD.encode(vec![7u8; length])
    }

    fn subscription_with_p256dh(p256dh: &str) -> Value {
        json!({
            "endpoint": "https://fcm.googleapis.com/fcm/send/abc",
            "keys": {"p256dh": p256dh, "auth": key(16)},
            "lang": "it",
        })
    }

    #[test]
    fn accepts_only_on_curve_uncompressed_points() {
        assert!(is_uncompressed_p256_point(VALID_P256DH));
        let mut off_curve = vec![4u8];
        off_curve.extend([7u8; 64]);
        let mut compressed_tag = URL_SAFE_NO_PAD.decode(VALID_P256DH).unwrap();
        compressed_tag[0] = 2;
        for invalid in [
            key(65),
            URL_SAFE_NO_PAD.encode(off_curve),
            URL_SAFE_NO_PAD.encode(compressed_tag),
            key(64),
        ] {
            assert!(!is_uncompressed_p256_point(&invalid));
            assert!(parse_subscription(&subscription_with_p256dh(&invalid)).is_err());
        }
    }

    #[test]
    fn allows_known_push_services() {
        for endpoint in [
            "https://fcm.googleapis.com/fcm/send/abc",
            "https://android.googleapis.com/gcm/send/abc",
            "https://jmt17.google.com/fcm/send/abc",
            "https://web.push.apple.com/QAbc",
            "https://updates.push.services.mozilla.com/wpush/v2/abc",
            "https://wns2-par02p.notify.windows.com/w/?token=abc",
        ] {
            assert!(is_allowed_endpoint(endpoint), "{endpoint}");
        }
    }

    #[test]
    fn rejects_other_endpoints() {
        for endpoint in [
            "http://fcm.googleapis.com/fcm/send/abc",
            "https://evil.example.com/fcm.googleapis.com",
            "https://fcm.googleapis.com.evil.com/x",
            "https://evilpush.apple.com/x",
            "https://jmt17.google.com/other/abc",
            "https://google.com/fcm/send/abc",
            "https://evilgoogle.com/fcm/send/abc",
            "https://user@fcm.googleapis.com/x",
            "https://fcm.googleapis.com:8443/x",
            "https://127.0.0.1/x",
            "not a url",
            "",
        ] {
            assert!(!is_allowed_endpoint(endpoint), "{endpoint}");
        }
    }

    #[test]
    fn parses_valid_subscription() {
        let mut body = subscription_with_p256dh(VALID_P256DH);
        body["lang"] = json!("en");
        let parsed = parse_subscription(&body).unwrap();
        assert_eq!(parsed.lang, Lang::En);
    }

    #[test]
    fn rejects_invalid_subscription_fields() {
        let valid = subscription_with_p256dh(VALID_P256DH);
        let mut wrong_key_length = valid.clone();
        wrong_key_length["keys"]["auth"] = json!(key(15));
        let mut wrong_lang = valid.clone();
        wrong_lang["lang"] = json!("fr");
        let mut wrong_host = valid.clone();
        wrong_host["endpoint"] = json!("https://example.com/x");
        let mut not_base64 = valid;
        not_base64["keys"]["p256dh"] = json!("***");
        for body in [wrong_key_length, wrong_lang, wrong_host, not_base64] {
            assert!(parse_subscription(&body).is_err());
        }
    }
}
