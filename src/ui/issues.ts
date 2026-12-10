import type { TFunction } from 'i18next';
import type { ParamKey, ValidationIssue } from '../core/params';
import { formatLength, type LengthUnit } from '../core/units';

/** Codes whose interpolation values are plain numbers rather than lengths in mm. */
const UNITLESS_CODES = new Set(['fretCountRange']);

export function issueMessage(issue: ValidationIssue, unit: LengthUnit, t: TFunction): string {
  const values = Object.fromEntries(
    Object.entries(issue.values ?? {}).map(([k, v]) => [
      k,
      UNITLESS_CODES.has(issue.code) ? String(v) : formatLength(v, unit),
    ]),
  );
  return t(`validation.${issue.code}`, values);
}

/** Groups messages by field, for display next to the inputs. */
export function messagesByField(
  issues: ValidationIssue[],
  unit: LengthUnit,
  t: TFunction,
): Partial<Record<ParamKey, string[]>> {
  const result: Partial<Record<ParamKey, string[]>> = {};
  for (const issue of issues) {
    (result[issue.field] ??= []).push(issueMessage(issue, unit, t));
  }
  return result;
}
