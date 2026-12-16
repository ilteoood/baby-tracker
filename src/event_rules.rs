use serde_json::{Map, Value};
use std::ops::RangeInclusive;

const MIN_TIMESTAMP_MS: i64 = 946_684_800_000;
const FUTURE_TOLERANCE_MS: i64 = 10 * 60 * 1000;
const MAX_NOTE_LENGTH: usize = 2000;
const MAX_MILESTONE_LENGTH: usize = 500;
const MAX_FOOD_LENGTH: usize = 120;
const MAX_MEDICINE_NAME_LENGTH: usize = 100;
const MAX_MEDICINE_DOSE_LENGTH: usize = 60;
const BOTTLE_ML: RangeInclusive<i64> = 1..=1000;
const PUMPING_ML: RangeInclusive<i64> = 1..=2000;
const WEIGHT_GRAMS: RangeInclusive<i64> = 200..=30_000;
const HEIGHT_MM: RangeInclusive<i64> = 200..=1500;
const HEAD_MM: RangeInclusive<i64> = 200..=700;
const CELSIUS: RangeInclusive<f64> = 30.0..=45.0;

#[derive(Debug, Default, Clone, PartialEq)]
pub struct EventDraft {
    pub kind: String,
    pub subtype: Option<String>,
    pub started_at: Option<i64>,
    pub ended_at: Option<i64>,
    pub data: Value,
    pub note: String,
}

#[derive(Debug, PartialEq)]
pub struct ValidEvent {
    pub kind: String,
    pub subtype: Option<String>,
    pub started_at: i64,
    pub ended_at: Option<i64>,
    pub data: Value,
    pub note: String,
}

type Rule<T> = Result<T, String>;

fn text_value(value: &Value, field: &str) -> Rule<String> {
    value
        .as_str()
        .map(str::to_string)
        .ok_or_else(|| format!("{field} must be a string"))
}

fn integer_value(value: &Value, field: &str) -> Rule<i64> {
    value
        .as_i64()
        .ok_or_else(|| format!("{field} must be an integer"))
}

impl EventDraft {
    pub fn apply_patch(&mut self, patch: &Value) -> Rule<()> {
        let fields = patch.as_object().ok_or("body must be a JSON object")?;
        for (key, value) in fields {
            match (key.as_str(), value) {
                ("kind", _) => self.kind = text_value(value, "kind")?,
                ("subtype", Value::Null) => self.subtype = None,
                ("subtype", _) => {
                    let subtype = text_value(value, "subtype")?;
                    let subtype = subtype.trim();
                    self.subtype = (!subtype.is_empty()).then(|| subtype.to_string());
                }
                ("startedAt", _) => self.started_at = Some(integer_value(value, "startedAt")?),
                ("endedAt", Value::Null) => self.ended_at = None,
                ("endedAt", _) => self.ended_at = Some(integer_value(value, "endedAt")?),
                ("data", Value::Null) => self.data = Value::Null,
                ("data", Value::Object(_)) => self.data = value.clone(),
                ("data", _) => return Err("data must be an object".to_string()),
                ("note", _) => self.note = text_value(value, "note")?,
                _ => {}
            }
        }
        Ok(())
    }

    pub fn validate(self, now: i64) -> Rule<ValidEvent> {
        let started_at = self.started_at.ok_or("startedAt is required")?;
        if started_at <= MIN_TIMESTAMP_MS || started_at > now + FUTURE_TOLERANCE_MS {
            return Err("startedAt is out of range".to_string());
        }
        if let Some(ended_at) = self.ended_at {
            if ended_at < started_at || ended_at > now + FUTURE_TOLERANCE_MS {
                return Err("endedAt is out of range".to_string());
            }
        }

        let note = self.note.trim().to_string();
        if note.chars().count() > MAX_NOTE_LENGTH {
            return Err(format!("note must be at most {MAX_NOTE_LENGTH} characters"));
        }

        let empty = Value::Object(Map::new());
        let data = if self.data.is_null() {
            &empty
        } else {
            &self.data
        };
        let (subtype, data) = canonical_data(&self.kind, self.subtype.as_deref(), data, &note)?;

        if self.ended_at.is_none() && !is_timer_capable(&self.kind, subtype.as_deref()) {
            return Err(format!("{} requires endedAt", self.kind));
        }

        Ok(ValidEvent {
            kind: self.kind,
            subtype,
            started_at,
            ended_at: self.ended_at,
            data,
            note,
        })
    }
}

#[derive(Debug, Clone, Copy, PartialEq)]
pub enum Column {
    Kind,
    Subtype,
    Data,
    StartedAt,
    EndedAt,
    Note,
}

impl Column {
    pub fn sql_name(self) -> &'static str {
        match self {
            Self::Kind => "kind",
            Self::Subtype => "subtype",
            Self::Data => "data",
            Self::StartedAt => "started_at",
            Self::EndedAt => "ended_at",
            Self::Note => "note",
        }
    }
}

pub fn patched_columns(patch: &Value) -> Vec<Column> {
    let has = |field: &str| patch.get(field).is_some();
    let mut columns = Vec::new();
    if has("kind") || has("subtype") || has("data") {
        columns.extend([Column::Kind, Column::Subtype, Column::Data]);
    }
    if has("startedAt") {
        columns.push(Column::StartedAt);
    }
    if has("endedAt") {
        columns.push(Column::EndedAt);
    }
    if has("note") {
        columns.push(Column::Note);
    }
    columns
}

pub fn is_timer_capable(kind: &str, subtype: Option<&str>) -> bool {
    match kind {
        "sleep" | "pumping" => true,
        "feed" => matches!(subtype, Some("breast_left" | "breast_right")),
        _ => false,
    }
}

fn optional_integer(data: &Value, field: &str, range: &RangeInclusive<i64>) -> Rule<Option<i64>> {
    match data.get(field) {
        None | Some(Value::Null) => Ok(None),
        Some(value) => {
            let number = integer_value(value, field)?;
            if range.contains(&number) {
                Ok(Some(number))
            } else {
                Err(format!(
                    "{field} must be between {} and {}",
                    range.start(),
                    range.end()
                ))
            }
        }
    }
}

fn required_integer(data: &Value, field: &str, range: &RangeInclusive<i64>) -> Rule<i64> {
    optional_integer(data, field, range)?.ok_or_else(|| format!("{field} is required"))
}

fn optional_text(data: &Value, field: &str, max_length: usize) -> Rule<Option<String>> {
    match data.get(field) {
        None | Some(Value::Null) => Ok(None),
        Some(value) => {
            let text = text_value(value, field)?;
            let text = text.trim();
            if text.chars().count() > max_length {
                return Err(format!("{field} must be at most {max_length} characters"));
            }
            Ok((!text.is_empty()).then(|| text.to_string()))
        }
    }
}

fn required_subtype(kind: &str, subtype: Option<&str>, allowed: &[&str]) -> Rule<String> {
    match subtype {
        Some(subtype) if allowed.contains(&subtype) => Ok(subtype.to_string()),
        _ => Err(format!(
            "{kind} subtype must be one of {}",
            allowed.join(", ")
        )),
    }
}

fn required_note(kind: &str, note: &str, max_length: usize) -> Rule<()> {
    if note.is_empty() {
        return Err(format!("{kind} requires a note"));
    }
    if note.chars().count() > max_length {
        return Err(format!(
            "{kind} note must be at most {max_length} characters"
        ));
    }
    Ok(())
}

fn object(entries: Vec<(&str, Value)>) -> Value {
    Value::Object(
        entries
            .into_iter()
            .map(|(key, value)| (key.to_string(), value))
            .collect(),
    )
}

fn canonical_data(
    kind: &str,
    subtype: Option<&str>,
    data: &Value,
    note: &str,
) -> Rule<(Option<String>, Value)> {
    match kind {
        "feed" => {
            let subtype = required_subtype(
                kind,
                subtype,
                &["breast_left", "breast_right", "bottle", "solids"],
            )?;
            let canonical = match subtype.as_str() {
                "bottle" => object(vec![(
                    "amountMl",
                    required_integer(data, "amountMl", &BOTTLE_ML)?.into(),
                )]),
                "solids" => match optional_text(data, "food", MAX_FOOD_LENGTH)? {
                    Some(food) => object(vec![("food", food.into())]),
                    None => object(vec![]),
                },
                _ => object(vec![]),
            };
            Ok((Some(subtype), canonical))
        }
        "diaper" => Ok((
            Some(required_subtype(kind, subtype, &["pee", "poop", "mixed"])?),
            object(vec![]),
        )),
        "sleep" | "bath" => Ok((None, object(vec![]))),
        "medicine" => {
            let name = optional_text(data, "name", MAX_MEDICINE_NAME_LENGTH)?
                .ok_or("medicine requires data.name")?;
            let mut entries = vec![("name", Value::from(name))];
            if let Some(dose) = optional_text(data, "dose", MAX_MEDICINE_DOSE_LENGTH)? {
                entries.push(("dose", dose.into()));
            }
            Ok((None, object(entries)))
        }
        "temperature" => {
            let celsius = data
                .get("celsius")
                .and_then(Value::as_f64)
                .filter(|celsius| CELSIUS.contains(celsius))
                .ok_or("temperature requires data.celsius between 30 and 45")?;
            Ok((None, object(vec![("celsius", celsius.into())])))
        }
        "growth" => {
            let measurements = [
                (
                    "weightGrams",
                    optional_integer(data, "weightGrams", &WEIGHT_GRAMS)?,
                ),
                ("heightMm", optional_integer(data, "heightMm", &HEIGHT_MM)?),
                ("headMm", optional_integer(data, "headMm", &HEAD_MM)?),
            ];
            let entries: Vec<(&str, Value)> = measurements
                .into_iter()
                .filter_map(|(field, value)| value.map(|value| (field, value.into())))
                .collect();
            if entries.is_empty() {
                return Err("growth requires at least one measurement".to_string());
            }
            Ok((None, object(entries)))
        }
        "pumping" => {
            let subtype = match subtype {
                None => None,
                Some(_) => Some(required_subtype(kind, subtype, &["left", "right", "both"])?),
            };
            let canonical = match optional_integer(data, "amountMl", &PUMPING_ML)? {
                Some(amount) => object(vec![("amountMl", amount.into())]),
                None => object(vec![]),
            };
            Ok((subtype, canonical))
        }
        "milestone" => {
            required_note(kind, note, MAX_MILESTONE_LENGTH)?;
            Ok((None, object(vec![])))
        }
        "note" => {
            required_note(kind, note, MAX_NOTE_LENGTH)?;
            Ok((None, object(vec![])))
        }
        _ => Err(format!("unknown kind '{kind}'")),
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    const NOW: i64 = 1_800_000_000_000;

    fn validate(body: Value) -> Rule<ValidEvent> {
        let mut draft = EventDraft::default();
        draft.apply_patch(&body)?;
        draft.validate(NOW)
    }

    fn event(kind: &str, subtype: Value, data: Value) -> Value {
        json!({
            "kind": kind,
            "subtype": subtype,
            "startedAt": NOW - 1000,
            "endedAt": NOW - 500,
            "data": data,
        })
    }

    #[test]
    fn accepts_bottle_and_drops_unknown_keys() {
        let valid = validate(event(
            "feed",
            json!("bottle"),
            json!({"amountMl": 90, "x": 1}),
        ))
        .unwrap();
        assert_eq!(valid.data, json!({"amountMl": 90}));
        assert_eq!(valid.subtype.as_deref(), Some("bottle"));
    }

    #[test]
    fn rejects_bottle_without_amount_or_with_wrong_type() {
        assert!(validate(event("feed", json!("bottle"), json!({}))).is_err());
        assert!(validate(event("feed", json!("bottle"), json!({"amountMl": "90"}))).is_err());
        assert!(validate(event("feed", json!("bottle"), json!({"amountMl": 1001}))).is_err());
        assert!(validate(event("feed", json!("bottle"), json!({"amountMl": 9.5}))).is_err());
    }

    #[test]
    fn accepts_solids_with_trimmed_food() {
        let valid = validate(event("feed", json!("solids"), json!({"food": "  pera "}))).unwrap();
        assert_eq!(valid.data, json!({"food": "pera"}));
        assert!(validate(event(
            "feed",
            json!("solids"),
            json!({"food": "x".repeat(121)})
        ))
        .is_err());
    }

    #[test]
    fn requires_valid_diaper_subtype() {
        assert!(validate(event("diaper", json!("pee"), json!({}))).is_ok());
        assert!(validate(event("diaper", Value::Null, json!({}))).is_err());
        assert!(validate(event("diaper", json!("other"), json!({}))).is_err());
    }

    #[test]
    fn timer_capable_kinds_allow_open_events() {
        for (kind, subtype) in [
            ("sleep", Value::Null),
            ("feed", json!("breast_left")),
            ("feed", json!("breast_right")),
            ("pumping", Value::Null),
        ] {
            let mut body = event(kind, subtype, json!({}));
            body["endedAt"] = Value::Null;
            assert_eq!(validate(body).unwrap().ended_at, None, "{kind}");
        }
    }

    #[test]
    fn other_kinds_require_ended_at() {
        for (kind, subtype, data) in [
            ("feed", json!("bottle"), json!({"amountMl": 50})),
            ("diaper", json!("pee"), json!({})),
            ("bath", Value::Null, json!({})),
        ] {
            let mut body = event(kind, subtype, data);
            body["endedAt"] = Value::Null;
            assert!(validate(body).is_err(), "{kind}");
        }
    }

    #[test]
    fn enforces_time_bounds() {
        let mut body = event("bath", Value::Null, json!({}));
        body["startedAt"] = json!(946_684_800_000i64);
        assert!(validate(body.clone()).is_err());
        body["startedAt"] = json!(NOW + 11 * 60 * 1000);
        body["endedAt"] = json!(NOW + 11 * 60 * 1000);
        assert!(validate(body.clone()).is_err());
        body["startedAt"] = json!(NOW - 1000);
        body["endedAt"] = json!(NOW - 2000);
        assert!(validate(body.clone()).is_err());
        body["startedAt"] = json!((NOW - 1000) as f64 + 0.5);
        assert!(validate(body).is_err());
    }

    #[test]
    fn validates_medicine() {
        let valid = validate(event(
            "medicine",
            Value::Null,
            json!({"name": " Tachipirina ", "dose": ""}),
        ))
        .unwrap();
        assert_eq!(valid.data, json!({"name": "Tachipirina"}));
        assert!(validate(event("medicine", Value::Null, json!({"name": "  "}))).is_err());
    }

    #[test]
    fn validates_temperature_range() {
        assert!(validate(event("temperature", Value::Null, json!({"celsius": 37.5}))).is_ok());
        assert!(validate(event("temperature", Value::Null, json!({"celsius": 29.9}))).is_err());
        assert!(validate(event("temperature", Value::Null, json!({"celsius": 45.1}))).is_err());
        assert!(validate(event("temperature", Value::Null, json!({}))).is_err());
    }

    #[test]
    fn growth_keeps_only_present_measurements() {
        let valid = validate(event(
            "growth",
            Value::Null,
            json!({"weightGrams": 4200, "extra": 1}),
        ))
        .unwrap();
        assert_eq!(valid.data, json!({"weightGrams": 4200}));
        assert!(validate(event("growth", Value::Null, json!({}))).is_err());
        assert!(validate(event("growth", Value::Null, json!({"headMm": 800}))).is_err());
    }

    #[test]
    fn pumping_subtype_and_amount_are_optional() {
        let valid = validate(event("pumping", json!("both"), json!({"amountMl": 80}))).unwrap();
        assert_eq!(valid.data, json!({"amountMl": 80}));
        assert!(validate(event("pumping", Value::Null, json!({}))).is_ok());
        assert!(validate(event("pumping", json!("middle"), json!({}))).is_err());
    }

    #[test]
    fn milestone_and_note_require_text() {
        let mut body = event("milestone", Value::Null, json!({}));
        assert!(validate(body.clone()).is_err());
        body["note"] = json!("Primo sorriso");
        assert!(validate(body).is_ok());
        let mut note = event("note", Value::Null, json!({}));
        note["note"] = json!("x".repeat(2001));
        assert!(validate(note).is_err());
    }

    #[test]
    fn rejects_unknown_kind() {
        assert!(validate(event("nap", Value::Null, json!({}))).is_err());
    }

    #[test]
    fn patch_keeps_absent_fields_and_clears_null_ones() {
        let mut draft = EventDraft::default();
        draft
            .apply_patch(&event("sleep", Value::Null, json!({})))
            .unwrap();
        draft
            .apply_patch(&json!({"endedAt": null, "note": "ciao"}))
            .unwrap();
        let valid = draft.validate(NOW).unwrap();
        assert_eq!(valid.ended_at, None);
        assert_eq!(valid.note, "ciao");
        assert_eq!(valid.started_at, NOW - 1000);
    }

    #[test]
    fn patch_rejects_wrong_types() {
        let mut draft = EventDraft::default();
        assert!(draft.apply_patch(&json!({"kind": 1})).is_err());
        assert!(draft.apply_patch(&json!({"data": []})).is_err());
        assert!(draft.apply_patch(&json!([])).is_err());
    }

    #[test]
    fn patched_columns_cover_only_touched_fields() {
        assert_eq!(patched_columns(&json!({"note": "x"})), vec![Column::Note]);
        assert_eq!(
            patched_columns(&json!({"endedAt": 5, "subtype": null})),
            vec![Column::Kind, Column::Subtype, Column::Data, Column::EndedAt]
        );
        assert!(patched_columns(&json!({"unknown": 1})).is_empty());
    }
}
