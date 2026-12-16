use serde::de::DeserializeOwned;
use serde_json::Value;
use wasm_bindgen::JsValue;
use worker::{Context, D1Database, D1PreparedStatement, Env, Request, Url};

use crate::error::{ApiError, ApiResult};

const MAX_DEVICE_ID_LENGTH: usize = 128;

pub struct App<'a> {
    pub env: Env,
    pub db: D1Database,
    pub ctx: &'a Context,
    pub url: Url,
    pub now: i64,
    pub device_id: String,
    pub cookie_header: Option<String>,
    pub client_ip: Option<String>,
}

pub fn text(value: &str) -> JsValue {
    JsValue::from_str(value)
}

pub fn number(value: i64) -> JsValue {
    JsValue::from_f64(value as f64)
}

pub fn nullable_text(value: Option<&str>) -> JsValue {
    value.map_or(JsValue::NULL, text)
}

pub fn nullable_number(value: Option<i64>) -> JsValue {
    value.map_or(JsValue::NULL, number)
}

impl<'a> App<'a> {
    pub fn new(request: &Request, env: Env, ctx: &'a Context) -> worker::Result<Self> {
        let headers = request.headers();
        let device_id = headers
            .get("X-Device-Id")?
            .unwrap_or_default()
            .trim()
            .chars()
            .take(MAX_DEVICE_ID_LENGTH)
            .collect();
        Ok(Self {
            db: env.d1("DB")?,
            env,
            ctx,
            url: request.url()?,
            now: worker::Date::now().as_millis() as i64,
            device_id,
            cookie_header: headers.get("Cookie")?,
            client_ip: headers.get("CF-Connecting-IP")?.filter(|ip| !ip.is_empty()),
        })
    }

    pub fn origin(&self) -> String {
        self.url.origin().ascii_serialization()
    }

    pub fn is_secure(&self) -> bool {
        self.url.scheme() == "https"
    }

    pub fn setting(&self, name: &str) -> Option<String> {
        self.env
            .var(name)
            .map(|value| value.to_string())
            .or_else(|_| self.env.secret(name).map(|secret| secret.to_string()))
            .ok()
            .filter(|value| !value.is_empty())
    }

    pub fn is_dev_mode(&self) -> bool {
        self.setting("DEV_MODE").as_deref() == Some("1")
    }

    pub fn statement(&self, sql: &str, params: &[JsValue]) -> ApiResult<D1PreparedStatement> {
        Ok(self.db.prepare(sql).bind(params)?)
    }

    pub async fn first<T: DeserializeOwned>(
        &self,
        sql: &str,
        params: &[JsValue],
    ) -> ApiResult<Option<T>> {
        Ok(self.statement(sql, params)?.first::<T>(None).await?)
    }

    pub async fn all<T: DeserializeOwned>(
        &self,
        sql: &str,
        params: &[JsValue],
    ) -> ApiResult<Vec<T>> {
        Ok(self.statement(sql, params)?.all().await?.results::<T>()?)
    }

    pub async fn run(&self, sql: &str, params: &[JsValue]) -> ApiResult<()> {
        self.statement(sql, params)?.run().await?;
        Ok(())
    }

    pub async fn batch(&self, statements: Vec<D1PreparedStatement>) -> ApiResult<()> {
        self.db.batch(statements).await?;
        Ok(())
    }
}

pub async fn read_json(request: &mut Request) -> ApiResult<Value> {
    request
        .json::<Value>()
        .await
        .map_err(|_| ApiError::bad_request("invalid_json", "request body must be valid JSON"))
}
