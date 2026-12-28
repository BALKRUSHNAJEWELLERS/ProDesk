// Typed application errors. `message` is safe to show to the client; never put secrets or internals in it.
export class AppError extends Error {
  constructor(message, { status = 500, code = "internal_error", details } = {}) {
    super(message);
    this.name = this.constructor.name;
    this.status = status;
    this.code = code;
    this.details = details;
  }
}
export class ValidationError extends AppError {
  constructor(details, message = "Invalid input") {
    super(message, { status: 400, code: "validation_error", details });
  }
}
export class UnauthorizedError extends AppError {
  constructor(message = "Authentication required") {
    super(message, { status: 401, code: "unauthorized" });
  }
}
export class ForbiddenError extends AppError {
  constructor(message = "You do not have access to this resource") {
    super(message, { status: 403, code: "forbidden" });
  }
}
export class NotFoundError extends AppError {
  // Also used instead of Forbidden when revealing existence would leak information.
  constructor(message = "Not found") {
    super(message, { status: 404, code: "not_found" });
  }
}
/** The request is valid but not allowed in the current state. */
export class ConflictError extends AppError {
  constructor(message, code = "invalid_state") {
    super(message, { status: 409, code });
  }
}
export class RateLimitError extends AppError {
  constructor(retryAfterSeconds) {
    super("Too many requests", { status: 429, code: "rate_limited", details: { retryAfterSeconds } });
    this.retryAfterSeconds = retryAfterSeconds;
  }
}
