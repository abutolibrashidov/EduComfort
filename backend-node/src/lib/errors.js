/** FastAPI-compatible errors: the body is always {"detail": ...}. */
export class HttpError extends Error {
  constructor(status, detail, headers) {
    super(typeof detail === "string" ? detail : JSON.stringify(detail));
    this.status = status;
    this.detail = detail;
    this.headers = headers;
  }
}

export const badRequest = (detail = "Bad request") => new HttpError(400, detail);
export const unauthorized = (detail = "Not authenticated") =>
  new HttpError(401, detail, { "WWW-Authenticate": "Bearer" });
export const forbidden = (detail = "Forbidden") => new HttpError(403, detail);
export const notFound = (detail = "Not found") => new HttpError(404, detail);

/** 422 in FastAPI's RequestValidationError shape. */
export function validationError(errors) {
  return new HttpError(
    422,
    errors.map(([loc, msg, type = "value_error"]) => ({ loc: ["body", ...[].concat(loc)], msg, type }))
  );
}
