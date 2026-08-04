import type { NextFunction, Request, RequestHandler, Response } from 'express';
import type { z } from 'zod';
import { BadRequestError, type ErrorDetail } from '../../lib/errors.js';

/**
 * Schema validation as middleware.
 *
 * The value here is not that it saves typing — it is that a validated request
 * is a *typed* request. After `validateBody(schema)` runs, the handler can read
 * `req.body` through the parsed value with full type information and no
 * optional chaining, because anything that did not match the schema never
 * reached the handler.
 *
 * We attach the parsed result to a new property rather than overwriting
 * `req.body`, so the raw payload remains available for logging.
 */

function toDetails(error: z.ZodError): ErrorDetail[] {
  return error.issues.map((issue) => ({
    path: issue.path.join('.') || '(root)',
    message: issue.message,
  }));
}

/**
 * Validate `req.body` and hand the parsed value to the handler.
 *
 * Returns a handler-wrapping function rather than mutating `req`, which keeps
 * the types honest: the callback's `body` parameter is `z.infer<S>`, full stop.
 */
export function withBody<S extends z.ZodType>(
  schema: S,
  handler: (body: z.infer<S>, req: Request, res: Response) => void | Promise<void>,
): RequestHandler {
  return (req: Request, res: Response, next: NextFunction) => {
    const result = schema.safeParse(req.body);
    if (!result.success) {
      next(new BadRequestError('Request body is invalid.', toDetails(result.error)));
      return;
    }

    // `void` on the promise is deliberate: Express 5 catches rejections from
    // async handlers itself, so we must not await here.
    void Promise.resolve(handler(result.data, req, res)).catch(next);
  };
}

/** Same idea for route parameters — `:roomId` is user input like any other. */
export function withParams<S extends z.ZodType>(
  schema: S,
  handler: (params: z.infer<S>, req: Request, res: Response) => void | Promise<void>,
): RequestHandler {
  return (req: Request, res: Response, next: NextFunction) => {
    const result = schema.safeParse(req.params);
    if (!result.success) {
      next(new BadRequestError('Request path is invalid.', toDetails(result.error)));
      return;
    }

    void Promise.resolve(handler(result.data, req, res)).catch(next);
  };
}

/** Both at once, for `POST /rooms/:roomId/join`. */
export function withParamsAndBody<P extends z.ZodType, B extends z.ZodType>(
  paramsSchema: P,
  bodySchema: B,
  handler: (
    input: { params: z.infer<P>; body: z.infer<B> },
    req: Request,
    res: Response,
  ) => void | Promise<void>,
): RequestHandler {
  return (req: Request, res: Response, next: NextFunction) => {
    const params = paramsSchema.safeParse(req.params);
    if (!params.success) {
      next(new BadRequestError('Request path is invalid.', toDetails(params.error)));
      return;
    }

    const body = bodySchema.safeParse(req.body);
    if (!body.success) {
      next(new BadRequestError('Request body is invalid.', toDetails(body.error)));
      return;
    }

    void Promise.resolve(handler({ params: params.data, body: body.data }, req, res)).catch(next);
  };
}
