use serde_json::json;
use worker::{Fetch, Headers, Method, Request, RequestInit};

const BREVO_ENDPOINT: &str = "https://api.brevo.com/v3/smtp/email";
const MAX_EMAIL_LENGTH: usize = 254;
const MAX_LOCAL_PART_LENGTH: usize = 64;
const LOCAL_PART_SYMBOLS: &str = ".!#$%&'*+/=?^_`{|}~-";

pub fn normalize_email(raw: &str) -> Option<String> {
    let email = raw.trim().to_lowercase();
    let (local, domain) = email.split_once('@')?;
    let local_is_valid = !local.is_empty()
        && local.len() <= MAX_LOCAL_PART_LENGTH
        && !local.starts_with('.')
        && !local.ends_with('.')
        && !local.contains("..")
        && local
            .chars()
            .all(|c| c.is_ascii_alphanumeric() || LOCAL_PART_SYMBOLS.contains(c));
    let labels: Vec<&str> = domain.split('.').collect();
    let domain_is_valid = labels.len() >= 2
        && labels.iter().all(|label| {
            !label.is_empty()
                && !label.starts_with('-')
                && !label.ends_with('-')
                && label.chars().all(|c| c.is_ascii_alphanumeric() || c == '-')
        });
    (email.len() <= MAX_EMAIL_LENGTH && local_is_valid && domain_is_valid).then_some(email)
}

pub fn display_name_from_email(email: &str) -> &str {
    email.split('@').next().unwrap_or(email)
}

pub struct Sender {
    pub name: Option<String>,
    pub email: String,
}

pub fn parse_sender(mail_from: &str) -> Option<Sender> {
    let trimmed = mail_from.trim();
    match trimmed.rsplit_once('<') {
        Some((name, address)) => {
            let email = address.strip_suffix('>')?.trim().to_string();
            let name = name.trim().trim_matches('"').trim().to_string();
            (!email.is_empty()).then_some(Sender {
                name: (!name.is_empty()).then_some(name),
                email,
            })
        }
        None => (!trimmed.is_empty()).then(|| Sender {
            name: None,
            email: trimmed.to_string(),
        }),
    }
}

fn magic_link_body(link: &str) -> String {
    format!(
        "Accedi ad Aurora: {link}\n\nSign in to Aurora: {link}\n\nIl link scade tra 15 minuti e funziona una sola volta. / The link expires in 15 minutes and works once."
    )
}

pub async fn send_magic_link(
    api_key: &str,
    mail_from: &str,
    recipient: &str,
    link: &str,
) -> Result<(), String> {
    let sender = parse_sender(mail_from).ok_or("MAIL_FROM is invalid")?;
    let sender_json = match &sender.name {
        Some(name) => json!({ "name": name, "email": sender.email }),
        None => json!({ "email": sender.email }),
    };
    let payload = json!({
        "sender": sender_json,
        "to": [{ "email": recipient }],
        "subject": "Accedi ad Aurora / Sign in to Aurora",
        "textContent": magic_link_body(link),
    });

    let headers = Headers::new();
    headers.set("api-key", api_key).map_err(|e| e.to_string())?;
    headers
        .set("content-type", "application/json")
        .map_err(|e| e.to_string())?;
    headers
        .set("accept", "application/json")
        .map_err(|e| e.to_string())?;
    let mut init = RequestInit::new();
    init.with_method(Method::Post)
        .with_headers(headers)
        .with_body(Some(payload.to_string().into()));
    let request = Request::new_with_init(BREVO_ENDPOINT, &init).map_err(|e| e.to_string())?;
    let response = Fetch::Request(request)
        .send()
        .await
        .map_err(|e| e.to_string())?;
    match response.status_code() {
        200..=299 => Ok(()),
        status => Err(format!("brevo responded with status {status}")),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn normalizes_valid_emails() {
        assert_eq!(
            normalize_email("  Mamma.Rossi+x@Example.COM "),
            Some("mamma.rossi+x@example.com".to_string())
        );
    }

    #[test]
    fn rejects_invalid_emails() {
        for email in [
            "",
            "plain",
            "a@b",
            "a b@c.com",
            "@c.com",
            "a@@c.com",
            "a..b@c.com",
            ".a@c.com",
            "a@-c.com",
            "a@c..com",
            "a@c.com.",
            "a<b>@c.com",
        ] {
            assert_eq!(normalize_email(email), None, "{email}");
        }
    }

    #[test]
    fn parses_sender_with_and_without_name() {
        let named = parse_sender("Aurora <aurora@ilteoood.xyz>").unwrap();
        assert_eq!(named.name.as_deref(), Some("Aurora"));
        assert_eq!(named.email, "aurora@ilteoood.xyz");
        let bare = parse_sender("aurora@ilteoood.xyz").unwrap();
        assert_eq!(bare.name, None);
        assert!(parse_sender("Aurora <>").is_none());
        assert!(parse_sender("").is_none());
    }

    #[test]
    fn derives_display_name_from_email() {
        assert_eq!(display_name_from_email("mamma@example.com"), "mamma");
    }
}
