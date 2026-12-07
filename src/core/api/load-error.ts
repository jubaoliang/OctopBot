import { OctopApiError } from './errors';

/**
 * Why a screen's data failed to load, in the terms its error state shows:
 *
 * - `network`: no answer at all (offline, wrong address, timeout, server down).
 * - `unauthorized`: the session is no longer valid.
 * - `notFound`: the server has no such resource or route (older server).
 * - `other`: any other server error, or a failure that never reached the
 *   transport (a malformed reply, a bug) — nothing more specific to say.
 */
export type LoadErrorKind = 'network' | 'unauthorized' | 'notFound' | 'other';

export function classifyLoadError(error: unknown): LoadErrorKind {
  if (!(error instanceof OctopApiError)) {
    // The HTTP client wraps every transport failure in an OctopApiError, so
    // anything else is not evidence of a connection problem.
    return 'other';
  }
  if (error.code === 'NETWORK_ERROR') {
    return 'network';
  }
  if (error.isAuthFailure || error.status === 403) {
    return 'unauthorized';
  }
  if (error.status === 404) {
    return 'notFound';
  }
  return 'other';
}
