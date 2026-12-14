// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { setupI18n } from '../i18n/index.ts';
import { ErrorBoundary } from './ErrorBoundary.tsx';

function Boom({ when }: { when: boolean }): null {
  if (when) throw new Error('The wiki changed a table');
  return null;
}

beforeAll(() => setupI18n('sv'));
afterEach(cleanup);

describe('a page that breaks', () => {
  it('shows what happened instead of a blank app, and another page tries again', () => {
    const quiet = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const view = render(
      <ErrorBoundary resetKey="quests/">
        <Boom when />
      </ErrorBoundary>,
    );
    const alert = screen.getByRole('alert');
    expect(alert.textContent).toContain('Något gick fel här');
    expect(screen.getByText('The wiki changed a table')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Ladda om' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Spara en kopia' })).toBeTruthy();

    view.rerender(
      <ErrorBoundary resetKey="hideout/">
        <Boom when={false} />
      </ErrorBoundary>,
    );
    expect(screen.queryByRole('alert')).toBeNull();
    quiet.mockRestore();
  });

  it('lets a broken panel be closed', () => {
    const quiet = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const close = vi.fn();
    render(
      <ErrorBoundary compact resetKey="palette" onClose={close}>
        <Boom when />
      </ErrorBoundary>,
    );
    expect(screen.queryByRole('button', { name: 'Försök igen' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Stäng' }));
    expect(close).toHaveBeenCalledTimes(1);
    quiet.mockRestore();
  });
});
