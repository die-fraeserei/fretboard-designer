import type { TFunction } from 'i18next';
import { formatLength, type LengthUnit } from '../core/units';

/** Codes whose interpolation values are plain numbers rather than lengths in mm. */
const UNITLESS_CODES = new Set([
  'fretCountRange',
  'stringCountRange',
  'pinFretRange',
  'perpendicularFretRange',
  'fanTooSteep',
  'pinGridCount',
]);

interface Issue<F extends string = string> {
  field: F;
  code: string;
  values?: Record<string, number>;
}

export function issueMessage(issue: Issue, unit: LengthUnit, t: TFunction): string {
  const values = Object.fromEntries(
    Object.entries(issue.values ?? {}).map(([k, v]) => [
      k,
      UNITLESS_CODES.has(issue.code) ? String(v) : formatLength(v, unit),
    ]),
  );
  return t(`validation.${issue.code}`, values);
}

/** Groups messages by field, for display next to the inputs. */
export function messagesByField<F extends string>(
  issues: Issue<F>[],
  unit: LengthUnit,
  t: TFunction,
): Partial<Record<F, string[]>> {
  const result: Partial<Record<F, string[]>> = {};
  for (const issue of issues) {
    (result[issue.field] ??= []).push(issueMessage(issue, unit, t));
  }
  return result;
}
