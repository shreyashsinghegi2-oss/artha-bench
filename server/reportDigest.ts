import { createHash } from 'crypto';

/**
 * Report verification codes.
 *
 * A code is the first 16 hex characters of a SHA-256 digest over the whole report except the
 * code itself, so editing any other field makes the code stop matching. It is a content
 * checksum, not a signature: it does not prove who produced a report.
 */
const CODE_LENGTH = 16;

/** JSON with object keys sorted at every level, so key order does not change the digest. */
function canonicalJson(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(canonicalJson).join(',')}]`;
  if (value !== null && typeof value === 'object') {
    const record = value as Record<string, unknown>;
    const entries = Object.keys(record)
      .sort()
      .map((key) => `${JSON.stringify(key)}:${canonicalJson(record[key])}`);
    return `{${entries.join(',')}}`;
  }
  return JSON.stringify(value);
}

export function computeVerificationCode(report: object): string {
  const { verificationCode: _ignored, ...content } = report as { verificationCode?: unknown };
  // Round-trip first so the digest matches what a client receives (undefined keys are dropped).
  const asSent: unknown = JSON.parse(JSON.stringify(content));
  return createHash('sha256').update(canonicalJson(asSent)).digest('hex').slice(0, CODE_LENGTH).toUpperCase();
}
