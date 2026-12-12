import { act, fireEvent, render, screen } from '@testing-library/react';
import { HelpButton } from './HelpButton';

const button = () => screen.getByRole('button', { name: 'Help: Scale length' });
const card = () => screen.queryByRole('tooltip');

describe('HelpButton', () => {
  afterEach(() => vi.useRealTimers());

  it('opens the card after hovering for 0.3 s and closes it on leaving', () => {
    vi.useFakeTimers();
    render(<HelpButton topic="scaleLength" label="Scale length" />);
    fireEvent.mouseEnter(button());
    act(() => vi.advanceTimersByTime(250));
    expect(card()).not.toBeInTheDocument();
    act(() => vi.advanceTimersByTime(100));
    expect(card()).toBeInTheDocument();
    fireEvent.mouseLeave(button());
    act(() => vi.advanceTimersByTime(200));
    expect(card()).not.toBeInTheDocument();
  });

  it('shows the title, the illustration and the text, and describes the button', () => {
    render(<HelpButton topic="scaleLength" label="Scale length" />);
    act(() => button().focus());
    const tooltip = screen.getByRole('tooltip');
    expect(tooltip).toHaveTextContent('Scale length');
    expect(tooltip).toHaveTextContent('Vibrating string length from the nut to the bridge saddle.');
    expect(screen.getByRole('img', { name: 'Scale length' })).toBeInTheDocument();
    expect(button()).toHaveAttribute('aria-expanded', 'true');
    expect(button()).toHaveAttribute('aria-describedby', tooltip.id);
    act(() => button().blur());
    expect(card()).not.toBeInTheDocument();
  });

  it('pins the card on click until Escape, a second click or a click elsewhere', () => {
    vi.useFakeTimers();
    render(<HelpButton topic="scaleLength" label="Scale length" />);
    fireEvent.click(button());
    fireEvent.mouseLeave(button());
    act(() => vi.advanceTimersByTime(500));
    expect(card()).toBeInTheDocument();

    fireEvent.keyDown(window, { key: 'Escape' });
    expect(card()).not.toBeInTheDocument();
    expect(button()).toHaveFocus();

    fireEvent.click(button());
    expect(card()).toBeInTheDocument();
    fireEvent.click(button());
    expect(card()).not.toBeInTheDocument();

    fireEvent.click(button());
    fireEvent.mouseDown(screen.getByRole('tooltip'));
    expect(card()).toBeInTheDocument();
    fireEvent.mouseDown(document.body);
    expect(card()).not.toBeInTheDocument();
  });
});
