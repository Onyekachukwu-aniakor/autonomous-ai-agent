import { useCallback, useEffect, useState } from 'react';
import { errorText } from '../api/client.js';

const REFRESH_MS = 30_000;

// Loads data, then again every 30 seconds while the page is on screen. `load`
// must stay the same function until what it loads changes (use useCallback).
export function useLoad(load) {
  const [state, setState] = useState({});
  const [again, setAgain] = useState(0);

  useEffect(() => {
    let active = true;
    const refresh = () =>
      load().then(
        (data) => active && setState({ load, data }),
        (error) => active && setState((old) => ({ load, data: old.load === load ? old.data : undefined, error: errorText(error) })),
      );
    refresh();
    const timer = setInterval(() => document.visibilityState === 'visible' && refresh(), REFRESH_MS);
    return () => {
      active = false;
      clearInterval(timer);
    };
  }, [load, again]);

  const reload = useCallback(() => setAgain((count) => count + 1), []);
  const setData = useCallback((data) => setState({ load, data }), [load]);
  // Nothing from the previous page or filter may show under the new one.
  const current = state.load === load ? state : {};
  return { data: current.data, error: current.error, setData, reload };
}
