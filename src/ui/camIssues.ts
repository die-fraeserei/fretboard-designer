import type { TFunction } from 'i18next';
import type { CamIssue } from '../core/cam/toolpath';
import { formatLength, type LengthUnit } from '../core/units';

/** Interpolation values that are not lengths (tool numbers). */
const UNITLESS = new Set(['number']);

export function camIssueMessage(issue: CamIssue, unit: LengthUnit, t: TFunction): string {
  const values = Object.fromEntries(
    Object.entries(issue.values ?? {}).map(([k, v]) => [
      k,
      UNITLESS.has(k) ? String(v) : formatLength(v, unit),
    ]),
  );
  return t(`cam.issues.${issue.code}`, values);
}
