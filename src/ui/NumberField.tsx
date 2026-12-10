import { useId, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { formatInputValue, parseInputValue, type LengthUnit } from '../core/units';

interface NumberFieldProps {
  label: string;
  /** Value in mm for lengths, plain number for counts. */
  value: number;
  /** `length` values are shown/entered in the current unit; `count` values are unitless integers. */
  kind: 'length' | 'count';
  unit: LengthUnit;
  onChange: (value: number) => void;
  errors?: string[];
  testId?: string;
}

/**
 * Numeric input that shows the value in the current display unit. While focused, the raw text is kept
 * so partial input ("6.", "0,") is not reformatted; every parseable keystroke updates the model, and on
 * blur the field shows the formatted model value again.
 */
export function NumberField({
  label,
  value,
  kind,
  unit,
  onChange,
  errors = [],
  testId,
}: NumberFieldProps) {
  const { t } = useTranslation();
  const id = useId();
  const [editText, setEditText] = useState<string | null>(null);
  const displayUnit: LengthUnit = kind === 'length' ? unit : 'mm';
  const formatted = formatInputValue(value, displayUnit);
  const text = editText ?? formatted;
  const parsed = parseInputValue(text, displayUnit);
  const allErrors =
    editText !== null && parsed === null ? [t('validation.notANumber'), ...errors] : errors;
  const errorId = `${id}-error`;

  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      <div className="input-with-unit">
        <input
          id={id}
          data-testid={testId}
          type="text"
          inputMode="decimal"
          value={text}
          aria-invalid={allErrors.length > 0}
          aria-describedby={allErrors.length > 0 ? errorId : undefined}
          onFocus={() => setEditText(formatted)}
          onBlur={() => setEditText(null)}
          onChange={(e) => {
            setEditText(e.target.value);
            const v = parseInputValue(e.target.value, displayUnit);
            if (v !== null) onChange(v);
          }}
        />
        {kind === 'length' && <span className="unit">{unit}</span>}
      </div>
      {allErrors.length > 0 && (
        <div id={errorId} className="field-error" role="alert">
          {allErrors.join(' ')}
        </div>
      )}
    </div>
  );
}
