import { OctopApiError } from './errors';

/** Why a `/api/health` probe did not confirm an Octop server. */
export type HealthProbeFailure = 'network' | 'not_octop' | 'server_error';

/**
 * An Octop health answer is a JSON object. An HTML page or plain text (a
 * router page, a captive portal, another web app) means some other service
 * answered on that address.
 */
export function isHealthPayload(body: unknown): boolean {
  return typeof body === 'object' && body !== null && !Array.isArray(body);
}

/**
 * Sorts a failed health probe: no answer at all, an answer from something
 * that isn't Octop (any 4xx — wrong port or path), or a server error (5xx).
 * Anything else (an aborted request, a non-API error) returns null.
 */
export function classifyHealthFailure(error: unknown): HealthProbeFailure | null {
  if (!(error instanceof OctopApiError)) {
    return null;
  }
  if (error.code === 'NETWORK_ERROR') {
    return 'network';
  }
  if (error.status >= 400 && error.status < 500) {
    return 'not_octop';
  }
  if (error.status >= 500) {
    return 'server_error';
  }
  return null;
}
