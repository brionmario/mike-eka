// One plain object holds an app's state. Actions change it, then call draw().
import { useSyncExternalStore } from 'react';
import { flushSync } from 'react-dom';

export function createStore<T extends object>(state: T) {
  const listeners = new Set<() => void>();
  let version = 0;
  const draw = () => {
    version += 1;
    for (const f of listeners) f();
  };
  const subscribe = (f: () => void) => {
    listeners.add(f);
    return () => { listeners.delete(f); };
  };
  return {
    state,
    draw,
    // For when the next step needs the page as it is now, like moving the focus.
    drawNow: () => flushSync(draw),
    useStore: () => {
      useSyncExternalStore(subscribe, () => version, () => 0);
      return state;
    },
  };
}
