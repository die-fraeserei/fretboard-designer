import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';

type Status = 'idle' | 'copied' | 'failed';
const TOAST_MS: Record<Status, number> = { idle: 0, copied: 2000, failed: 5000 };

/**
 * Share icon: copies the current URL (which always contains the design, see initUrlSync) to the
 * clipboard and confirms with a short toast.
 */
export function ShareButton() {
  const { t } = useTranslation();
  const [status, setStatus] = useState<Status>('idle');

  useEffect(() => {
    if (status === 'idle') return;
    const id = setTimeout(() => setStatus('idle'), TOAST_MS[status]);
    return () => clearTimeout(id);
  }, [status]);

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(window.location.href);
      setStatus('copied');
    } catch {
      setStatus('failed');
    }
  };

  return (
    <div className="menu-wrap">
      <button
        type="button"
        className="header-button icon"
        aria-label={t('share.button')}
        title={t('share.button')}
        onClick={() => void copy()}
      >
        <svg
          width="18"
          height="18"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
          focusable="false"
        >
          <circle cx="18" cy="5" r="3" />
          <circle cx="6" cy="12" r="3" />
          <circle cx="18" cy="19" r="3" />
          <line x1="8.6" y1="13.5" x2="15.4" y2="17.5" />
          <line x1="15.4" y1="6.5" x2="8.6" y2="10.5" />
        </svg>
      </button>
      <span role="status" className={`toast${status === 'idle' ? '' : ' show'}`}>
        {status === 'copied' && t('share.copied')}
        {status === 'failed' && t('share.failed')}
      </span>
    </div>
  );
}
