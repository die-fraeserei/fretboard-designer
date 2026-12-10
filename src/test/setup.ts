import '@testing-library/jest-dom/vitest';
import { cleanup } from '@testing-library/react';
import i18n from '../i18n';
import { initialDesign, useDesignStore } from '../state/designStore';

// Every test starts from a clean slate: default design, English, empty storage.
beforeEach(async () => {
  localStorage.clear();
  useDesignStore.setState(initialDesign());
  await i18n.changeLanguage('en');
});

// Unmount before the next beforeEach changes the language, so no update happens outside act().
afterEach(() => {
  cleanup();
});
