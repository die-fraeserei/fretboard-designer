import type { ReactNode } from 'react';
import { useMenu } from './useMenu';

export interface MenuOption<T extends string> {
  value: T;
  label: string;
  icon?: ReactNode;
}

interface MenuButtonProps<T extends string> {
  /** What is chosen, e.g. "Language"; the button is named "<label>: <current option>". */
  label: string;
  value: T;
  options: MenuOption<T>[];
  onChange: (value: T) => void;
  /** Shows only the icon of the current option in the button (e.g. a flag). */
  iconOnly?: boolean;
}

/** Dropdown in the header: a button showing the current choice and a menu of radio items. */
export function MenuButton<T extends string>({
  label,
  value,
  options,
  onChange,
  iconOnly = false,
}: MenuButtonProps<T>) {
  const { open, close, wrapRef, buttonProps, menuProps } = useMenu();
  const current = options.find((o) => o.value === value) ?? options[0]!;

  return (
    <div className="menu-wrap" ref={wrapRef}>
      <button
        {...buttonProps}
        type="button"
        className="header-button"
        aria-label={`${label}: ${current.label}`}
        title={label}
      >
        {current.icon}
        {!iconOnly && <span>{current.label}</span>}
        <span className="caret" aria-hidden="true">
          ▾
        </span>
      </button>
      {open && (
        <div className="menu" aria-label={label} {...menuProps}>
          {options.map((o) => (
            <button
              key={o.value}
              type="button"
              role="menuitemradio"
              aria-checked={o.value === value}
              tabIndex={-1}
              onClick={() => {
                onChange(o.value);
                close();
              }}
            >
              {o.icon}
              <span>{o.label}</span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
