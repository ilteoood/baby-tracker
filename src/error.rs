use serde::Serialize;
use serde_json::json;
use worker::{console_error, Response};

pub type ApiResult<T> = Result<T, ApiError>;

#[derive(Debug)]
pub struct ApiError {
    status: u16,
    code: &'static str,
    message: String,
}

impl ApiError {
    pub fn new(status: u16, code: &'static str, message: impl Into<String>) -> Self {
        Self {
            status,
            code,
            message: message.into(),
        }
    }

    pub fn bad_request(code: &'static str, message: impl Into<String>) -> Self {
        Self::new(400, code, message)
    }

    pub fn unauthorized() -> Self {
        Self::new(401, "unauthorized", "authentication required")
    }

    pub fn not_found() -> Self {
        Self::new(404, "not_found", "resource not found")
    }

    pub fn into_response(self) -> worker::Result<Response> {
        json_response(
            self.status,
            &json!({ "error": self.code, "message": self.message }),
        )
    }
}

impl From<worker::Error> for ApiError {
    fn from(error: worker::Error) -> Self {
        console_error!("internal error: {error}");
        Self::new(500, "internal", "internal error")
    }
}

pub fn json_response<T: Serialize>(status: u16, body: &T) -> worker::Result<Response> {
    let mut response = Response::from_json(body)?.with_status(status);
    response.headers_mut().set("Cache-Control", "no-store")?;
    Ok(response)
}
