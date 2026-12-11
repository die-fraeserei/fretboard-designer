import { useState, type ReactNode } from 'react';

const STORAGE_PREFIX = 'fretboard-designer.section.';

function storedOpen(id: string): boolean | null {
  try {
    const v = localStorage.getItem(STORAGE_PREFIX + id);
    return v === null ? null : v === 'open';
  } catch {
    return null;
  }
}

interface SectionProps {
  /** Stable id, used to remember the open state. */
  id: string;
  title: string;
  /** Open state until the user toggles the section (then the stored state wins). */
  defaultOpen?: boolean;
  /** Keeps the section open, e.g. while one of its fields has an error. */
  forceOpen?: boolean;
  /** Short summary shown in the header while the section is closed. */
  summary?: string;
  children: ReactNode;
}

/** Collapsible card (`<details>`) of the parameter panel; the open state is kept in localStorage. */
export function Section({
  id,
  title,
  defaultOpen = true,
  forceOpen = false,
  summary,
  children,
}: SectionProps) {
  const [open, setOpen] = useState(() => storedOpen(id) ?? defaultOpen);
  const shown = open || forceOpen;

  return (
    <details
      className="section"
      data-testid={`section-${id}`}
      open={shown}
      onToggle={(e) => {
        const now = e.currentTarget.open;
        if (now === shown) return;
        if (!now && forceOpen) {
          e.currentTarget.open = true;
          return;
        }
        setOpen(now);
        try {
          localStorage.setItem(STORAGE_PREFIX + id, now ? 'open' : 'closed');
        } catch {
          // Not remembered without storage.
        }
      }}
    >
      <summary>
        <span className="section-title">{title}</span>
        {!shown && summary && <span className="section-summary">{summary}</span>}
      </summary>
      <div className="section-body">{children}</div>
    </details>
  );
}
