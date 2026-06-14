/* Shared error vocabulary for all services. HTTP mapping mirrors the
   monolith's conventions (auth_required=401, forbidden=403, etc.). */
export class AppError extends Error {
  constructor(code, message, status = 500, details = undefined) {
    super(message);
    this.name = 'AppError';
    this.code = code;
    this.status = status;
    if (details !== undefined) this.details = details;
  }
  toJSON() {
    const body = { error: this.code, message: this.message };
    if (this.details !== undefined) body.details = this.details;
    return body;
  }
}
export class AuthRequiredError extends AppError {
  constructor(message = 'Please sign in to continue.') { super('auth_required', message, 401); }
}
export class ForbiddenError extends AppError {
  constructor(message = 'Admin access required.') { super('forbidden', message, 403); }
}
export class NotFoundError extends AppError {
  constructor(message = 'Not found.') { super('not_found', message, 404); }
}
export class BadRequestError extends AppError {
  constructor(message = 'Bad request.', details) { super('bad_request', message, 400, details); }
}
export class UpstreamError extends AppError {
  constructor(message = 'Upstream dependency failed.') { super('upstream_failed', message, 502); }
}
export class ServiceUnavailableError extends AppError {
  constructor(message = 'Service temporarily unavailable.') { super('service_unavailable', message, 503); }
}
