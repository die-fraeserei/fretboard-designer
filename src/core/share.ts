import { z } from 'zod';
import { jobParamsSchema, sanitizeJob, type JobParams } from './jobParams';
import { storedParamsSchema, type FretboardParams } from './params';
import { completeStoredParams } from './presets';
import type { LengthUnit } from './units';

/**
 * Shareable design state, encoded into the URL hash as `#design=<base64url(JSON)>`.
 * Versioned so the format can evolve; unknown versions are rejected.
 */
export interface SharedDesign {
  params: FretboardParams;
  unit: LengthUnit;
  /** Material & blank (iteration 11); links created before have none. */
  job?: JobParams;
}

const HASH_KEY = 'design';
const FORMAT_VERSION = 1;

const sharedSchema = z.object({
  v: z.literal(FORMAT_VERSION),
  unit: z.enum(['mm', 'in']),
  // Links from before iteration 15 have no string parameters: they are completed.
  params: storedParamsSchema,
  job: jobParamsSchema.optional(),
});

function toBase64Url(text: string): string {
  const bytes = new TextEncoder().encode(text);
  let binary = '';
  for (const b of bytes) binary += String.fromCharCode(b);
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function fromBase64Url(encoded: string): string {
  const b64 = encoded.replace(/-/g, '+').replace(/_/g, '/');
  const binary = atob(b64 + '='.repeat((4 - (b64.length % 4)) % 4));
  return new TextDecoder().decode(Uint8Array.from(binary, (c) => c.charCodeAt(0)));
}

/** Returns the hash fragment (including `#`) for a design. */
export function encodeDesignHash(design: SharedDesign): string {
  const payload = { v: FORMAT_VERSION, unit: design.unit, params: design.params, job: design.job };
  return `#${HASH_KEY}=${toBase64Url(JSON.stringify(payload))}`;
}

/** Parses a URL hash; returns `null` if there is no (valid) design in it. */
export function decodeDesignHash(hash: string): SharedDesign | null {
  const match = new RegExp(`^#?${HASH_KEY}=([A-Za-z0-9_-]+)$`).exec(hash);
  if (!match) return null;
  try {
    const parsed = sharedSchema.safeParse(JSON.parse(fromBase64Url(match[1]!)));
    if (!parsed.success) return null;
    const { unit, job } = parsed.data;
    const params = completeStoredParams(parsed.data.params);
    return job ? { params, unit, job: sanitizeJob(job) } : { params, unit };
  } catch {
    return null;
  }
}
