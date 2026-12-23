import { useState } from 'react';
import { formatInputValue, parseInputValue, type LengthUnit } from '../core/units';

interface CellInputProps {
  /** Value in mm for lengths, plain number for counts; `null` shows the placeholder (empty field). */
  value: number | null;
  kind: 'length' | 'count';
  unit: LengthUnit;
  label: string;
  testId: string;
  onChange: (value: number) => void;
  /** With a placeholder, an emptied field reports `null` (the default value of `placeholder`). */
  placeholder?: number;
  onClear?: () => void;
  disabled?: boolean;
  invalid?: boolean;
}

/**
 * A bare number input for table cells and the fret pairs, with the same editing behaviour as
 * `NumberField`: the raw text is kept while focused, every parseable keystroke updates the model.
 */
export function CellInput({
  value,
  kind,
  unit,
  label,
  testId,
  onChange,
  placeholder,
  onClear,
  disabled = false,
  invalid = false,
}: CellInputProps) {
  const [editText, setEditText] = useState<string | null>(null);
  const displayUnit: LengthUnit = kind === 'length' ? unit : 'mm';
  const formatted = value === null ? '' : formatInputValue(value, displayUnit);
  return (
    <input
      type="text"
      inputMode="decimal"
      aria-label={label}
      aria-invalid={invalid || undefined}
      data-testid={testId}
      disabled={disabled}
      placeholder={
        placeholder === undefined ? undefined : formatInputValue(placeholder, displayUnit)
      }
      value={editText ?? formatted}
      onFocus={() => setEditText(formatted)}
      onBlur={() => setEditText(null)}
      onChange={(e) => {
        setEditText(e.target.value);
        if (e.target.value.trim() === '' && onClear) {
          onClear();
          return;
        }
        const v = parseInputValue(e.target.value, displayUnit);
        if (v !== null) onChange(v);
      }}
    />
  );
}
