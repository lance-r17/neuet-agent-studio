import { describe, expect, it, vi } from 'vitest';

vi.mock('react', async () => {
  const actual = await vi.importActual<typeof import('react')>('react');
  return {
    ...actual,
    useId: () => 'outbox-test-id',
  };
});

import { THEMES } from '../../../engine/themes';
import { OutputOutboxStation } from '../OutputOutboxStation';
import { bindPropEvents } from '../types';

describe('OutputOutboxStation typed keyboard and click activation', () => {
  it('invokes onSelect once on click, Enter, and Space without synthetic mouse casts', () => {
    let activations = 0;
    let prevented = 0;
    const elem = OutputOutboxStation({
      x: 120,
      y: 90,
      T: THEMES.daylight,
      outputCount: 8,
      events: bindPropEvents('boxes', 'Outbox', 2, 1, 'outbox', (_key, ev) => {
        ev.stopPropagation();
        activations += 1;
      }),
    });

    const rootProps = elem.props as {
      role?: string;
      tabIndex?: number;
      onClick?: (ev: { stopPropagation: () => void }) => void;
      onKeyDown?: (ev: {
        key: string;
        preventDefault: () => void;
        stopPropagation: () => void;
      }) => void;
    };

    expect(rootProps.role).toBe('button');
    expect(rootProps.tabIndex).toBe(0);

    const makeKeyEv = (key: string) => ({
      key,
      preventDefault: () => {
        prevented += 1;
      },
      stopPropagation: () => {},
    });

    rootProps.onClick?.({ stopPropagation: () => {} });
    rootProps.onKeyDown?.(makeKeyEv('Enter'));
    rootProps.onKeyDown?.(makeKeyEv(' '));
    rootProps.onKeyDown?.(makeKeyEv('Escape'));

    expect(activations).toBe(3);
    expect(prevented).toBe(2);
  });
});
