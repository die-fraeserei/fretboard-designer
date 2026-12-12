import { createRoot } from 'react-dom/client';
import './index.css';
import { StartupError } from './ui/StartupError';

const root = createRoot(document.getElementById('root')!);

// The app module validates the configuration while loading; show its errors on the page.
import('./start')
  .then(({ start }) => start(root))
  .catch((error: unknown) => {
    console.error(error);
    root.render(<StartupError error={error} />);
  });
