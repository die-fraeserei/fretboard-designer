import { useTranslation } from 'react-i18next';
import { sideDotToolDiameter, CAM_STRATEGY } from '../config/camStrategy';
import type { FretboardParams } from '../core/params';
import { validateSideDots } from '../core/sideDots';
import { formatLength, type LengthUnit } from '../core/units';
import { useDesignStore } from '../state/designStore';
import { CheckboxField } from './CheckboxField';
import { Section } from './Section';

/** The tool number of the side-dot operation (S1, iteration 24). */
function sideDotToolNumber(): number {
  const op = CAM_STRATEGY.setups
    .flatMap((s) => s.operations)
    .find((o) => o.geometry === 'sideDots');
  return op?.tool ?? 0;
}

/**
 * The "Side dots" section of the parameter panel (iteration 24): the switch and a note. The dots
 * themselves are placed in the Side dots tab.
 */
export function SideDotSection({ params, unit }: { params: FretboardParams; unit: LengthUnit }) {
  const { t } = useTranslation();
  const setSideDots = useDesignStore((s) => s.setSideDots);
  const on = params.sideDots;
  const dots = params.sideDotFrets.reduce((n, f) => n + f.dots.length, 0);
  const problems = on
    ? new Set(validateSideDots(params).map((i) => `${i.fret}-${i.dot ?? ''}`)).size
    : 0;
  return (
    <Section
      id="sidedots"
      title={t('panel.sideDots')}
      defaultOpen={false}
      summary={on ? t('sideDots.summary', { count: dots }) : t('sideDots.off')}
    >
      <CheckboxField
        label={t('params.sideDots')}
        help="sideDots"
        checked={on}
        onChange={setSideDots}
      />
      {on && (
        <p className="mode-note full" data-testid="side-dot-note">
          {t('sideDots.note', {
            dots,
            frets: params.sideDotFrets.length,
            tool: sideDotToolNumber(),
            diameter: formatLength(sideDotToolDiameter(), unit),
          })}
        </p>
      )}
      {problems > 0 && (
        <p className="field-error full" role="alert" data-testid="side-dot-problems">
          {t('sideDots.problems', { count: problems })}
        </p>
      )}
    </Section>
  );
}
