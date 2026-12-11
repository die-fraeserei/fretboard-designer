import { useMemo } from 'react';
import type { CamConfig } from '../config/cam';
import type { CamIssue } from '../core/cam/toolpath';
import { camConfigFor, validateJob } from '../core/jobParams';
import { useDesignStore } from '../state/designStore';

/**
 * The CAM configuration of the current job settings (material & blank, fixture), or the issue
 * that they are invalid. The field messages themselves are shown in the parameter panel.
 */
export function useCamJob(): { config: CamConfig; issues: CamIssue[] } {
  const job = useDesignStore((s) => s.job);
  return useMemo(() => {
    const invalid = validateJob(job).length > 0;
    return { config: camConfigFor(job), issues: invalid ? [{ code: 'invalidJob' }] : [] };
  }, [job]);
}
