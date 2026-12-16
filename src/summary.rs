use serde_json::Value;

const MAX_QUOTED_TEXT: usize = 60;
const MS_PER_MINUTE: i64 = 60_000;

#[derive(Clone, Copy, Debug, PartialEq)]
pub enum Lang {
    It,
    En,
}

impl Lang {
    pub fn parse(value: &str) -> Option<Self> {
        match value {
            "it" => Some(Self::It),
            "en" => Some(Self::En),
            _ => None,
        }
    }

    pub fn from_stored(value: &str) -> Self {
        Self::parse(value).unwrap_or(Self::It)
    }

    fn pick<'a>(self, italian: &'a str, english: &'a str) -> &'a str {
        match self {
            Self::It => italian,
            Self::En => english,
        }
    }
}

#[derive(Clone, Copy, Debug, PartialEq)]
pub enum Action {
    Added,
    Updated,
    Deleted,
}

#[derive(Clone, Debug)]
pub struct EventFacts {
    pub kind: String,
    pub subtype: Option<String>,
    pub data: Value,
    pub note: String,
    pub duration_ms: Option<i64>,
}

pub fn format_duration(duration_ms: i64) -> Option<String> {
    let minutes = duration_ms / MS_PER_MINUTE;
    match (minutes / 60, minutes % 60) {
        (0, 0) => None,
        (0, minutes) => Some(format!("{minutes}m")),
        (hours, 0) => Some(format!("{hours}h")),
        (hours, minutes) => Some(format!("{hours}h {minutes}m")),
    }
}

fn truncate(text: &str) -> String {
    if text.chars().count() <= MAX_QUOTED_TEXT {
        return text.to_string();
    }
    let kept: String = text.chars().take(MAX_QUOTED_TEXT).collect();
    format!("{}…", kept.trim_end())
}

fn join(parts: Vec<Option<String>>) -> String {
    parts.into_iter().flatten().collect::<Vec<_>>().join(" · ")
}

fn number(data: &Value, field: &str) -> Option<i64> {
    data.get(field).and_then(Value::as_i64)
}

fn text(data: &Value, field: &str) -> Option<String> {
    data.get(field).and_then(Value::as_str).map(truncate)
}

pub fn describe(facts: &EventFacts, lang: Lang) -> String {
    let subtype = facts.subtype.as_deref().unwrap_or_default();
    let duration = facts.duration_ms.and_then(format_duration);
    let data = &facts.data;
    let note = (!facts.note.is_empty()).then(|| truncate(&facts.note));
    match facts.kind.as_str() {
        "feed" => {
            let detail = match subtype {
                "breast_left" => Some(lang.pick("Seno sinistro", "Left breast").to_string()),
                "breast_right" => Some(lang.pick("Seno destro", "Right breast").to_string()),
                "bottle" => Some(match number(data, "amountMl") {
                    Some(amount) => format!("{} {amount} ml", lang.pick("Biberon", "Bottle")),
                    None => lang.pick("Biberon", "Bottle").to_string(),
                }),
                _ => Some(match text(data, "food") {
                    Some(food) => format!("{}: {food}", lang.pick("Svezzamento", "Solids")),
                    None => lang.pick("Svezzamento", "Solids").to_string(),
                }),
            };
            join(vec![
                Some(lang.pick("Pappa", "Feed").to_string()),
                detail,
                duration,
            ])
        }
        "sleep" => join(vec![
            Some(lang.pick("Nanna", "Sleep").to_string()),
            duration,
        ]),
        "diaper" => match subtype {
            "pee" => lang.pick("Pipì", "Pee").to_string(),
            "poop" => lang.pick("Cacca", "Poop").to_string(),
            _ => lang.pick("Pipì e cacca", "Pee and poop").to_string(),
        },
        "medicine" => join(vec![
            Some(lang.pick("Medicina", "Medicine").to_string()),
            text(data, "name"),
            text(data, "dose"),
        ]),
        "temperature" => join(vec![
            Some(lang.pick("Temperatura", "Temperature").to_string()),
            data.get("celsius")
                .and_then(Value::as_f64)
                .map(|celsius| format!("{celsius:.1} °C")),
        ]),
        "growth" => join(vec![
            Some(lang.pick("Crescita", "Growth").to_string()),
            number(data, "weightGrams").map(|grams| format!("{grams} g")),
            number(data, "heightMm").map(|mm| format!("{} cm", mm as f64 / 10.0)),
            number(data, "headMm")
                .map(|mm| format!("{} {} cm", lang.pick("testa", "head"), mm as f64 / 10.0)),
        ]),
        "pumping" => {
            let side = match subtype {
                "left" => Some(lang.pick("Sinistro", "Left").to_string()),
                "right" => Some(lang.pick("Destro", "Right").to_string()),
                "both" => Some(lang.pick("Entrambi", "Both").to_string()),
                _ => None,
            };
            join(vec![
                Some(lang.pick("Tiralatte", "Pumping").to_string()),
                side,
                number(data, "amountMl").map(|amount| format!("{amount} ml")),
                duration,
            ])
        }
        "bath" => lang.pick("Bagnetto", "Bath").to_string(),
        "milestone" => join(vec![
            Some(lang.pick("Traguardo", "Milestone").to_string()),
            note,
        ]),
        _ => join(vec![Some(lang.pick("Nota", "Note").to_string()), note]),
    }
}

pub fn push_body(actor: &str, action: Action, facts: &EventFacts, lang: Lang) -> String {
    let verb = match (action, lang) {
        (Action::Added, Lang::It) => "ha aggiunto",
        (Action::Updated, Lang::It) => "ha aggiornato",
        (Action::Deleted, Lang::It) => "ha eliminato",
        (Action::Added, Lang::En) => "added",
        (Action::Updated, Lang::En) => "updated",
        (Action::Deleted, Lang::En) => "deleted",
    };
    format!("{actor} {verb}: {}", describe(facts, lang))
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    fn facts(kind: &str, subtype: Option<&str>, data: Value) -> EventFacts {
        EventFacts {
            kind: kind.to_string(),
            subtype: subtype.map(str::to_string),
            data,
            note: String::new(),
            duration_ms: None,
        }
    }

    #[test]
    fn formats_durations() {
        assert_eq!(format_duration(30_000), None);
        assert_eq!(format_duration(45 * MS_PER_MINUTE), Some("45m".into()));
        assert_eq!(format_duration(60 * MS_PER_MINUTE), Some("1h".into()));
        assert_eq!(format_duration(80 * MS_PER_MINUTE), Some("1h 20m".into()));
    }

    #[test]
    fn localizes_added_bottle() {
        let bottle = facts("feed", Some("bottle"), json!({"amountMl": 90}));
        assert_eq!(
            push_body("Mamma", Action::Added, &bottle, Lang::It),
            "Mamma ha aggiunto: Pappa · Biberon 90 ml"
        );
        assert_eq!(
            push_body("Mum", Action::Added, &bottle, Lang::En),
            "Mum added: Feed · Bottle 90 ml"
        );
    }

    #[test]
    fn localizes_updated_sleep_with_duration() {
        let mut sleep = facts("sleep", None, json!({}));
        sleep.duration_ms = Some(80 * MS_PER_MINUTE);
        assert_eq!(
            push_body("Papà", Action::Updated, &sleep, Lang::It),
            "Papà ha aggiornato: Nanna · 1h 20m"
        );
    }

    #[test]
    fn localizes_deleted_diaper() {
        let pee = facts("diaper", Some("pee"), json!({}));
        assert_eq!(
            push_body("Mamma", Action::Deleted, &pee, Lang::It),
            "Mamma ha eliminato: Pipì"
        );
        assert_eq!(
            push_body(
                "Mum",
                Action::Deleted,
                &facts("diaper", Some("mixed"), json!({})),
                Lang::En
            ),
            "Mum deleted: Pee and poop"
        );
    }

    #[test]
    fn describes_every_kind() {
        let cases = [
            (
                facts("feed", Some("breast_left"), json!({})),
                "Pappa · Seno sinistro",
            ),
            (
                facts("feed", Some("breast_right"), json!({})),
                "Pappa · Seno destro",
            ),
            (
                facts("feed", Some("solids"), json!({"food": "pera"})),
                "Pappa · Svezzamento: pera",
            ),
            (
                facts(
                    "medicine",
                    None,
                    json!({"name": "Tachipirina", "dose": "2 ml"}),
                ),
                "Medicina · Tachipirina · 2 ml",
            ),
            (
                facts("temperature", None, json!({"celsius": 37.5})),
                "Temperatura · 37.5 °C",
            ),
            (
                facts(
                    "growth",
                    None,
                    json!({"weightGrams": 4200, "heightMm": 550, "headMm": 380}),
                ),
                "Crescita · 4200 g · 55 cm · testa 38 cm",
            ),
            (
                facts("pumping", Some("both"), json!({"amountMl": 80})),
                "Tiralatte · Entrambi · 80 ml",
            ),
            (facts("bath", None, json!({})), "Bagnetto"),
        ];
        for (facts, expected) in cases {
            assert_eq!(describe(&facts, Lang::It), expected);
        }
    }

    #[test]
    fn quotes_truncated_notes() {
        let mut note = facts("note", None, json!({}));
        note.note = "a".repeat(100);
        assert_eq!(
            describe(&note, Lang::En).chars().count(),
            "Note · ".chars().count() + 61
        );
    }

    #[test]
    fn parses_languages() {
        assert_eq!(Lang::parse("en"), Some(Lang::En));
        assert_eq!(Lang::parse("fr"), None);
        assert_eq!(Lang::from_stored("fr"), Lang::It);
    }
}
