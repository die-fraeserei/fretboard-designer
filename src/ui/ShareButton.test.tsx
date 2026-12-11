import { act, fireEvent, render, screen } from '@testing-library/react';
import { ShareButton } from './ShareButton';

describe('ShareButton', () => {
  afterEach(() => vi.useRealTimers());

  it('is an icon button that copies the URL and shows a short toast', async () => {
    vi.useFakeTimers();
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true });
    render(<ShareButton />);
    const button = screen.getByRole('button', { name: 'Copy share link' });
    expect(button).toHaveAttribute('title', 'Copy share link');
    expect(button).not.toHaveTextContent(/\w/);
    await act(async () => {
      fireEvent.click(button);
    });
    expect(writeText).toHaveBeenCalledWith(window.location.href);
    expect(screen.getByRole('status')).toHaveTextContent('Link copied to clipboard.');
    expect(screen.getByRole('status')).toHaveClass('show');
    act(() => vi.advanceTimersByTime(2100));
    expect(screen.getByRole('status')).toBeEmptyDOMElement();
  });

  it('says so when the clipboard is not available', async () => {
    Object.defineProperty(navigator, 'clipboard', {
      value: { writeText: vi.fn().mockRejectedValue(new Error('denied')) },
      configurable: true,
    });
    render(<ShareButton />);
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Copy share link' }));
    });
    expect(screen.getByRole('status')).toHaveTextContent('Could not copy');
  });
});
