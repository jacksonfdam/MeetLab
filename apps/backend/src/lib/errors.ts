/**
 * The application error hierarchy.
 *
 * Why bother, when you could just `res.status(404).json(...)` at the call site?
 * Because the moment error responses are constructed inline, they diverge. One
 * route returns `{ error: 'not found' }`, another `{ message: 'Not found' }`,
 * a third leaks a stack trace in production. Throwing a typed error and
 * formatting it in exactly one place — the error middleware — makes that
 * impossible by construction.
 *
 * It also means route handlers read as a straight line of happy path, with
 * failures as `throw` rather than as early returns that must each remember to
 * `return` (forgetting the `return` after `res.json()` is one of the most
 * common Express bugs there is).
 */

export interface ErrorDetail {
  path: string;
  message: string;
}

export class AppError extends Error {
  readonly status: number;
  readonly code: string;
  readonly details: ErrorDetail[] | undefined;
  /**
   * Whether the message is safe to show a user. Unexpected errors get a
   * generic message in production so we never leak internals to the client.
   */
  readonly expose: boolean;

  constructor(
    status: number,
    code: string,
    message: string,
    options?: { details?: ErrorDetail[]; cause?: unknown },
  ) {
    super(message, options?.cause === undefined ? undefined : { cause: options.cause });
    this.name = new.target.name;
    this.status = status;
    this.code = code;
    this.details = options?.details;
    this.expose = status < 500;
  }
}

export class BadRequestError extends AppError {
  constructor(message: string, details?: ErrorDetail[]) {
    super(400, 'BAD_REQUEST', message, details === undefined ? undefined : { details });
  }
}

export class UnauthorizedError extends AppError {
  constructor(message = 'Authentication is required.') {
    super(401, 'UNAUTHORIZED', message);
  }
}

export class NotFoundError extends AppError {
  constructor(message = 'Resource not found.', code = 'NOT_FOUND') {
    super(404, code, message);
  }
}

export class ConflictError extends AppError {
  constructor(message: string, code = 'CONFLICT') {
    super(409, code, message);
  }
}

export class TooManyRequestsError extends AppError {
  constructor(message = 'Too many requests. Please slow down.') {
    super(429, 'RATE_LIMITED', message);
  }
}
