import { AxiosError } from 'axios';

/**
 * What a failed request means for the app.
 * offline: no answer (no connection, timed out, or the server is down behind its proxy).
 * auth: the session has ended; signing in again is needed.
 * conflict: an edit made on top of an older version (409).
 * gone: the entry no longer exists (404, 410).
 * rejected: the server refused the request (400, 403, 422).
 * server: the server failed (other 5xx); worth trying again later.
 */
export type FailureKind = 'offline' | 'auth' | 'conflict' | 'gone' | 'rejected' | 'server';

export function classifyFailure(e: unknown): FailureKind {
  if (e instanceof AxiosError) {
    if (!e.response) return 'offline';
    const status = e.response.status;
    if (status === 502 || status === 503 || status === 504) return 'offline';
    if (status === 401) return 'auth';
    if (status === 409) return 'conflict';
    if (status === 404 || status === 410) return 'gone';
    if (status >= 500) return 'server';
    return 'rejected';
  }
  // Thrown by the API client when there is no refresh token to renew the session with
  if (e instanceof Error && e.message === 'No refresh token') return 'auth';
  return 'server';
}

/** The error thrown when the app already knows the server cannot be reached and has no copy to show. */
export function offlineError(): AxiosError {
  return new AxiosError('The server cannot be reached', AxiosError.ERR_NETWORK);
}

export function isOfflineFailure(e: unknown): boolean {
  return classifyFailure(e) === 'offline';
}

export interface FieldError {
  field?: string;
  message: string;
}

/** The server's own message for a failed request, if it sent one. */
export function serverMessage(e: unknown): string | undefined {
  if (e instanceof AxiosError) {
    const msg = (e.response?.data as { message?: unknown } | undefined)?.message;
    if (typeof msg === 'string' && msg.trim()) return msg;
  }
  return undefined;
}

/** Field-level errors from a 422 answer. */
export function serverFieldErrors(e: unknown): FieldError[] | undefined {
  if (e instanceof AxiosError) {
    const errs = (e.response?.data as { errors?: unknown } | undefined)?.errors;
    if (Array.isArray(errs)) {
      return errs
        .filter((x): x is FieldError => !!x && typeof (x as FieldError).message === 'string')
        .map((x) => ({ field: x.field, message: x.message }));
    }
  }
  return undefined;
}

/** The record sent back with a 409 answer: the entry as it is on the server now. */
export function conflictCurrent<T>(e: unknown): T | undefined {
  if (e instanceof AxiosError && e.response?.status === 409) {
    return (e.response.data as { data?: T } | undefined)?.data;
  }
  return undefined;
}
