import type { CamTool } from '../../config/camStrategy';

/**
 * Neutral toolpath representation (IR), independent of G-code syntax. All coordinates are
 * machine WCS coordinates in mm (see docs/design.md §8.1, §8.3); feeds in mm/min.
 */
export type Move =
  /** Rapid move; omitted axes stay where they are. */
  | { type: 'rapid'; x?: number; y?: number; z?: number }
  /** Linear cutting move to an absolute position. */
  | { type: 'feed'; x: number; y: number; z: number; feed: number }
  | { type: 'comment'; text: string };

export interface ToolpathSection {
  /** Operation id from cam-strategy.json, e.g. `F2`. */
  id: string;
  name: string;
  tool: CamTool;
  spindleRpm: number;
  /** Lowest Z of the section, for the tool list comment. */
  zMin: number;
  moves: Move[];
}

export interface CamProgram {
  programNumber: number;
  workOffset: string;
  comment: string;
  /** Setup instructions, written as comments at the top of the program. */
  notes: string[];
  sections: ToolpathSection[];
}

export type CamIssueCode =
  | 'invalidJob'
  | 'invalidPins'
  | 'toolWiderThanSlot'
  | 'slotDeeperThanFlute'
  | 'boardExceedsFixture'
  | 'boardExceedsFixtureHead'
  | 'blankTooThin'
  | 'pinOutsideBoard'
  | 'pinHoleTooDeep'
  | 'toolWiderThanPin'
  | 'pinOutsideJig'
  | 'noSideDots'
  | 'invalidSideDots';

export interface CamIssue {
  code: CamIssueCode;
  values?: Record<string, number>;
}
