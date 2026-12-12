import { useId } from 'react';
import { HelpButton } from './help/HelpButton';
import type { HelpTopic } from './help/topics';

interface CheckboxFieldProps {
  label: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
  /** Shows a help button (ⓘ) with this topic next to the label. */
  help?: HelpTopic;
}

/**
 * A framed row with the label on the left and the checkbox (styled as a switch) on the right.
 * A click anywhere in the frame, except on the help button, toggles it.
 */
export function CheckboxField({ label, checked, onChange, help }: CheckboxFieldProps) {
  const id = useId();
  return (
    <div
      className="field framed toggle full"
      onClick={(e) => e.target === e.currentTarget && onChange(!checked)}
    >
      <span className="field-head">
        <label htmlFor={id}>{label}</label>
        {help && <HelpButton topic={help} label={label} />}
      </span>
      <input
        id={id}
        type="checkbox"
        className="switch"
        checked={checked}
        onChange={(e) => onChange(e.target.checked)}
      />
    </div>
  );
}
