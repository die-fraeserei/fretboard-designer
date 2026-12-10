import { useState } from 'react';
import { useTranslation } from 'react-i18next';

/** Copies the current URL (which always contains the design, see initUrlSync) to the clipboard. */
export function ShareButton() {
  const { t } = useTranslation();
  const [status, setStatus] = useState<'idle' | 'copied' | 'failed'>('idle');

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(window.location.href);
      setStatus('copied');
    } catch {
      setStatus('failed');
    }
  };

  return (
    <span className="share">
      <button type="button" onClick={() => void copy()}>
        {t('share.button')}
      </button>
      <span role="status" className="share-status">
        {status === 'copied' && t('share.copied')}
        {status === 'failed' && t('share.failed')}
      </span>
    </span>
  );
}
