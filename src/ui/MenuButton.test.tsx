import { fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { MenuButton } from './MenuButton';

function Harness({ onChange = () => {} }: { onChange?: (v: string) => void }) {
  const [value, setValue] = useState<'a' | 'b' | 'c'>('b');
  return (
    <>
      <MenuButton
        label="Letter"
        value={value}
        options={[
          { value: 'a', label: 'Alpha' },
          { value: 'b', label: 'Bravo' },
          { value: 'c', label: 'Charlie' },
        ]}
        onChange={(v) => {
          setValue(v);
          onChange(v);
        }}
      />
      <p>outside</p>
    </>
  );
}

const button = () => screen.getByRole('button', { name: /^Letter: / });

describe('MenuButton', () => {
  it('shows the current choice and opens a menu of radio items', async () => {
    render(<Harness />);
    expect(button()).toHaveAccessibleName('Letter: Bravo');
    expect(button()).toHaveAttribute('aria-expanded', 'false');
    expect(screen.queryByRole('menu')).not.toBeInTheDocument();
    await userEvent.click(button());
    expect(button()).toHaveAttribute('aria-expanded', 'true');
    expect(screen.getByRole('menu', { name: 'Letter' })).toBeInTheDocument();
    expect(screen.getByRole('menuitemradio', { name: 'Bravo' })).toHaveAttribute(
      'aria-checked',
      'true',
    );
    // The checked item gets the focus.
    expect(screen.getByRole('menuitemradio', { name: 'Bravo' })).toHaveFocus();
  });

  it('selects an item by click and closes', async () => {
    const onChange = vi.fn();
    render(<Harness onChange={onChange} />);
    await userEvent.click(button());
    await userEvent.click(screen.getByRole('menuitemradio', { name: 'Charlie' }));
    expect(onChange).toHaveBeenCalledWith('c');
    expect(screen.queryByRole('menu')).not.toBeInTheDocument();
    expect(button()).toHaveAccessibleName('Letter: Charlie');
    expect(button()).toHaveFocus();
  });

  it('works with the keyboard', async () => {
    const onChange = vi.fn();
    render(<Harness onChange={onChange} />);
    button().focus();
    await userEvent.keyboard('{ArrowDown}');
    expect(screen.getByRole('menuitemradio', { name: 'Bravo' })).toHaveFocus();
    await userEvent.keyboard('{ArrowDown}');
    expect(screen.getByRole('menuitemradio', { name: 'Charlie' })).toHaveFocus();
    await userEvent.keyboard('{ArrowDown}');
    expect(screen.getByRole('menuitemradio', { name: 'Alpha' })).toHaveFocus();
    await userEvent.keyboard('{End}');
    expect(screen.getByRole('menuitemradio', { name: 'Charlie' })).toHaveFocus();
    await userEvent.keyboard('{Home}{Enter}');
    expect(onChange).toHaveBeenCalledWith('a');
    expect(screen.queryByRole('menu')).not.toBeInTheDocument();
  });

  it('closes with Escape and on an outside click without changing the value', async () => {
    const onChange = vi.fn();
    render(<Harness onChange={onChange} />);
    await userEvent.click(button());
    await userEvent.keyboard('{Escape}');
    expect(screen.queryByRole('menu')).not.toBeInTheDocument();
    expect(button()).toHaveFocus();
    await userEvent.click(button());
    fireEvent.mouseDown(screen.getByText('outside'));
    expect(screen.queryByRole('menu')).not.toBeInTheDocument();
    expect(onChange).not.toHaveBeenCalled();
  });
});
