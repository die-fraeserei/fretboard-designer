import '@testing-library/jest-dom/vitest';
import { createElement } from 'react';
import { cleanup } from '@testing-library/react';
import i18n from '../i18n';
import { initialDesign, useDesignStore } from '../state/designStore';
import { DEFAULT_DISPLAY, useDisplayStore } from '../state/displayStore';
import { usePanelStore } from '../state/panelStore';

// Every test starts from a clean slate: default design and display, English, empty storage.
beforeEach(async () => {
  localStorage.clear();
  useDesignStore.setState(initialDesign());
  useDisplayStore.setState({ display: { ...DEFAULT_DISPLAY } });
  usePanelStore.setState({ advanced: false });
  await i18n.changeLanguage('en');
});

// Unmount before the next beforeEach changes the language, so no update happens outside act().
afterEach(() => {
  cleanup();
});

// jsdom has no WebGL: the 3D view is replaced by a stub in unit/component tests and covered by Playwright.
vi.mock('../ui/View3D', () => ({
  View3D: () => createElement('div', { 'data-testid': 'view-3d-stub' }),
}));

// The CAM tab's three.js scene is stubbed the same way; it exposes its props for assertions.
vi.mock('../ui/CamScene', () => ({
  CamScene: (props: {
    cursor: number;
    visibleOps: string[];
    head: { segment: number; position: number[] } | null;
    resetSignal?: number;
  }) =>
    createElement('div', {
      'data-testid': 'cam-scene-stub',
      'data-cursor': props.cursor,
      'data-head': props.head ? props.head.position.map((v) => v.toFixed(3)).join(',') : '',
      'data-ops': props.visibleOps.join(','),
      'data-resets': props.resetSignal ?? 0,
    }),
}));
