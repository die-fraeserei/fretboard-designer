import { useEffect, useId, useRef, useState, type KeyboardEvent } from 'react';
import { createPortal } from 'react-dom';
import { useTranslation } from 'react-i18next';
import type { FretboardParams } from '../core/params';
import { isPresetId, presetFileFor, presetIdFromName, serializePreset } from '../core/presets';
import { downloadFile } from './download';

interface PresetDialogProps {
  params: FretboardParams;
  onClose: () => void;
}

/**
 * "Export → Preset": asks for a name and downloads the current geometry as a preset file
 * (`<id>.json`, docs/design.md §5). Escape or "Cancel" closes it; Tab stays inside the dialog.
 */
export function PresetDialog({ params, onClose }: PresetDialogProps) {
  const { t } = useTranslation();
  const [name, setName] = useState('');
  const dialogRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const titleId = useId();
  const hintId = useId();
  const id = presetIdFromName(name);

  useEffect(() => inputRef.current?.focus(), []);

  const download = () => {
    const file = presetFileFor(params, name);
    if (!file) return;
    downloadFile(`${file.id}.json`, serializePreset(file), 'application/json');
    onClose();
  };

  const onKeyDown = (e: KeyboardEvent) => {
    if (e.key === 'Escape') {
      e.preventDefault();
      onClose();
      return;
    }
    if (e.key !== 'Tab') return;
    const focusable = Array.from(
      dialogRef.current?.querySelectorAll<HTMLElement>('input, button:not(:disabled)') ?? [],
    );
    const first = focusable[0];
    const last = focusable.at(-1);
    if (e.shiftKey && document.activeElement === first) {
      e.preventDefault();
      last?.focus();
    } else if (!e.shiftKey && document.activeElement === last) {
      e.preventDefault();
      first?.focus();
    }
  };

  // Rendered into <body>: the Export menu lives in the header, whose colours must not apply.
  return createPortal(
    <div className="dialog-backdrop" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div
        ref={dialogRef}
        className="dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        onKeyDown={onKeyDown}
      >
        <h2 id={titleId}>{t('presetDialog.title')}</h2>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            download();
          }}
        >
          <div className="field framed">
            <label htmlFor={`${titleId}-name`}>{t('presetDialog.name')}</label>
            <input
              ref={inputRef}
              id={`${titleId}-name`}
              type="text"
              value={name}
              placeholder={t('presetDialog.placeholder')}
              aria-describedby={hintId}
              autoComplete="off"
              onChange={(e) => setName(e.target.value)}
            />
          </div>
          <div id={hintId} className="dialog-hint">
            {id === '' ? (
              name.trim() !== '' && <p className="field-error">{t('presetDialog.invalid')}</p>
            ) : (
              <>
                <p>{t('presetDialog.file', { file: `${id}.json` })}</p>
                {isPresetId(id) && <p className="warning">{t('presetDialog.exists', { id })}</p>}
              </>
            )}
            <p>{t('presetDialog.howTo', { id: id || '…' })}</p>
          </div>
          <div className="dialog-buttons">
            <button type="button" onClick={onClose}>
              {t('presetDialog.cancel')}
            </button>
            <button type="submit" className="primary" disabled={id === ''}>
              {t('presetDialog.download')}
            </button>
          </div>
        </form>
      </div>
    </div>,
    document.body,
  );
}
