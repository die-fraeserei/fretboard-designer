import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useTranslation } from 'react-i18next';
import { HelpIllustration } from './illustrations';
import type { HelpTopic } from './topics';

const OPEN_DELAY = 300;
const CLOSE_DELAY = 150;
const GAP = 10;

interface HelpButtonProps {
  topic: HelpTopic;
  /** The field label: the card title and part of the button name. */
  label: string;
}

/**
 * The ⓘ next to a field label (§3.2). Hovering it for 0.3 s or focusing it shows the help card;
 * clicking pins the card until Esc, a second click or a click elsewhere. The card is rendered
 * into <body> next to the button, so the panel's overflow does not clip it.
 */
export function HelpButton({ topic, label }: HelpButtonProps) {
  const { t } = useTranslation();
  const cardId = useId();
  const buttonRef = useRef<HTMLButtonElement>(null);
  const cardRef = useRef<HTMLDivElement>(null);
  const timer = useRef<number | undefined>(undefined);
  /** Set while Esc returns the focus to the button, which must not reopen the card. */
  const skipFocus = useRef(false);
  const [open, setOpen] = useState(false);
  const [pinned, setPinned] = useState(false);
  const [pos, setPos] = useState<{ left: number; top: number } | null>(null);

  const schedule = (fn: () => void, ms: number) => {
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(fn, ms);
  };
  const close = useCallback(() => {
    window.clearTimeout(timer.current);
    setOpen(false);
    setPinned(false);
  }, []);
  useEffect(() => () => window.clearTimeout(timer.current), []);

  // Place the card to the right of the button, or to its left if it does not fit; keep it on screen.
  const place = useCallback(() => {
    const button = buttonRef.current;
    const card = cardRef.current;
    if (!button || !card) return;
    const b = button.getBoundingClientRect();
    const width = card.offsetWidth;
    const height = card.offsetHeight;
    let left = b.right + GAP;
    if (left + width > window.innerWidth - GAP) left = Math.max(GAP, b.left - GAP - width);
    const top = Math.max(GAP, Math.min(b.top - GAP, window.innerHeight - GAP - height));
    setPos({ left, top });
  }, []);
  useLayoutEffect(() => {
    if (open) place();
  }, [open, place]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: globalThis.KeyboardEvent) => {
      if (e.key === 'Escape') {
        close();
        skipFocus.current = true;
        buttonRef.current?.focus();
        skipFocus.current = false;
      }
    };
    const onDown = (e: MouseEvent) => {
      const target = e.target as Node;
      if (!buttonRef.current?.contains(target) && !cardRef.current?.contains(target)) close();
    };
    window.addEventListener('keydown', onKey);
    window.addEventListener('mousedown', onDown);
    window.addEventListener('resize', place);
    window.addEventListener('scroll', place, true);
    return () => {
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('mousedown', onDown);
      window.removeEventListener('resize', place);
      window.removeEventListener('scroll', place, true);
    };
  }, [open, close, place]);

  const leave = () => {
    if (!pinned) schedule(() => setOpen(false), CLOSE_DELAY);
    else window.clearTimeout(timer.current);
  };

  return (
    <>
      <button
        ref={buttonRef}
        type="button"
        className="help-button"
        aria-label={t('help.button', { label })}
        aria-expanded={open}
        aria-controls={open ? cardId : undefined}
        aria-describedby={open ? cardId : undefined}
        data-testid={`help-${topic}`}
        onMouseEnter={() => schedule(() => setOpen(true), open ? 0 : OPEN_DELAY)}
        onMouseLeave={leave}
        onFocus={() => !skipFocus.current && setOpen(true)}
        onBlur={() => !pinned && setOpen(false)}
        onClick={() => {
          if (pinned) close();
          else {
            window.clearTimeout(timer.current);
            setOpen(true);
            setPinned(true);
          }
        }}
      >
        i
      </button>
      {open &&
        createPortal(
          <div
            ref={cardRef}
            id={cardId}
            role="tooltip"
            className="help-card"
            data-testid="help-card"
            style={pos ? { left: pos.left, top: pos.top } : { visibility: 'hidden' }}
            onMouseEnter={() => window.clearTimeout(timer.current)}
            onMouseLeave={leave}
          >
            <h3>{label}</h3>
            <HelpIllustration topic={topic} label={label} />
            <p>{t(`help.text.${topic}`)}</p>
          </div>,
          document.body,
        )}
    </>
  );
}
