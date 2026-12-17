import { useMemo } from 'react';
import type { CamConfig } from '../config/cam';
import type { CamIssue } from '../core/cam/toolpath';
import type { FretboardGeometry } from '../core/fretboard';
import { camConfigFor, validateJob } from '../core/jobParams';
import type { FretboardParams } from '../core/params';
import { validatePins } from '../core/pins';
import { useDesignStore } from '../state/designStore';

/**
 * The CAM configuration of the current job settings (material & blank, fixture, index pins), or
 * the issue that they are invalid. The field messages themselves are shown in the parameter panel.
 * The index pins are checked against the board when it is given (iteration 19).
 */
export function useCamJob(
  params?: FretboardParams,
  geometry?: FretboardGeometry,
): { config: CamConfig; issues: CamIssue[] } {
  const job = useDesignStore((s) => s.job);
  return useMemo(() => {
    const config = camConfigFor(job);
    const issues: CamIssue[] = [];
    if (validateJob(job).length > 0) issues.push({ code: 'invalidJob' });
    if (params && geometry && validatePins(job, params, geometry, config).length > 0)
      issues.push({ code: 'invalidPins' });
    return { config, issues };
  }, [job, params, geometry]);
}
