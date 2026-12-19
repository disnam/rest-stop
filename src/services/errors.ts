export type ErrorCode =
  | 'not_found' | 'too_far' | 'same_place' | 'no_route' | 'busy' | 'not_configured'
  | 'key_rejected' | 'timeout' | 'upstream' | 'seats_unavailable' | 'offline' | 'cancelled' | 'bad_request';

export class AppError extends Error {
  constructor(public code: ErrorCode, public detail?: string) {
    super(code);
  }
}

export const asAppError = (e: unknown): AppError =>
  e instanceof AppError
    ? e
    : (e as { code?: string })?.code === 'seats_unavailable'
      ? new AppError('seats_unavailable')
      : (e as { name?: string })?.name === 'AbortError'
        ? new AppError('cancelled')
        : typeof navigator !== 'undefined' && navigator.onLine === false
          ? new AppError('offline')
          : new AppError('upstream');
