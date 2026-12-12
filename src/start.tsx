import { StrictMode } from 'react';
import type { Root } from 'react-dom/client';
import './i18n';
import { App } from './App';
import { initUrlSync } from './state/designStore';

/**
 * Starts the app. Importing this module loads and validates the configuration (presets, CAM
 * config), so main.tsx imports it dynamically to show configuration errors on the page.
 */
export function start(root: Root) {
  initUrlSync();
  root.render(
    <StrictMode>
      <App />
    </StrictMode>,
  );
}
