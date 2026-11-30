// Errors raised by store actions. `code` is stable; screens map codes to translated messages.
export class StoreError extends Error {
  // `details` carries what a screen needs to explain the error: { fields } for field errors, { retryAt } for a lockout.
  constructor(code, message = code, details = {}) {
    super(message);
    this.name = 'StoreError';
    this.code = code;
    this.details = details;
  }
}
// Codes: unauthenticated, forbidden, not_found, offline, invalid, unit_not_recognised, invalid_credentials, locked, email_taken,
// invalid_code.
