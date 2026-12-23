import { useTranslation } from 'react-i18next';
import type { HelpTopic } from './topics';
import { useHelpCard } from './useHelpCard';

interface HelpButtonProps {
  topic: HelpTopic;
  /** The field label: the card title and part of the button name. */
  label: string;
}

/** The ⓘ next to a field label (§3.2), showing the help card of its topic. */
export function HelpButton({ topic, label }: HelpButtonProps) {
  const { t } = useTranslation();
  const { triggerProps, card } = useHelpCard<HTMLButtonElement>(topic, label);
  return (
    <>
      <button
        type="button"
        className="help-button"
        aria-label={t('help.button', { label })}
        data-testid={`help-${topic}`}
        {...triggerProps}
      >
        i
      </button>
      {card}
    </>
  );
}
