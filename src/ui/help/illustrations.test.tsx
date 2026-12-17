import { act, render } from '@testing-library/react';
import i18n from '../../i18n';
import en from '../../i18n/locales/en.json';
import de from '../../i18n/locales/de.json';
import { HelpIllustration } from './illustrations';
import { HELP_TOPICS } from './topics';

describe('help illustrations', () => {
  afterEach(() => act(() => void i18n.changeLanguage('en')));

  it('has a text for every topic in English and German, and no text without a topic', () => {
    expect(Object.keys(en.help.text).sort()).toEqual([...HELP_TOPICS].sort());
    expect(Object.keys(de.help.text).sort()).toEqual([...HELP_TOPICS].sort());
  });

  it.each(['en', 'de'])('draws every topic with translated labels (%s)', async (language) => {
    await act(() => i18n.changeLanguage(language));
    for (const topic of HELP_TOPICS) {
      const { container, unmount } = render(<HelpIllustration topic={topic} label={topic} />);
      const svg = container.querySelector('svg[role="img"]');
      expect(svg, topic).toHaveAttribute('aria-label', topic);
      // A missing translation would show its key.
      expect(svg!.textContent, topic).not.toMatch(/help\.ill\.|materials\./);
      expect(
        svg!.querySelectorAll('path, rect, line, polygon, circle').length,
        topic,
      ).toBeGreaterThan(3);
      unmount();
    }
  });

  it('explains both states of the flat switch: a flat and a radiused picture', () => {
    const { container } = render(<HelpIllustration topic="flat" label="Flat (no radius)" />);
    const svgs = container.querySelectorAll('svg[role="img"]');
    expect(svgs).toHaveLength(2);
    expect(svgs[0]).toHaveTextContent('flat, no radius');
    expect(svgs[1]).toHaveTextContent('radiused');
    expect(svgs[1]).toHaveAttribute('aria-label', 'Flat (no radius): radiused');
  });
});
