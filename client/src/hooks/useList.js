import { useCallback } from 'react';
import { useSearchParams } from 'react-router';
import { useLoad } from './useLoad.js';

const LIMIT = 20;

// A filtered, paged list whose filters are kept in the address, so that going back
// or sharing a link shows the same list. `defaults` names each filter and must be
// a constant outside the component.
export function useList(list, defaults) {
  const [params, setParams] = useSearchParams();
  const query = params.toString();
  const page = Math.max(1, Number.parseInt(params.get('page'), 10) || 1);

  const load = useCallback(() => {
    const given = new URLSearchParams(query);
    const wanted = Object.keys(defaults).map((name) => [name, given.get(name) ?? defaults[name]]);
    return list({ ...Object.fromEntries(wanted.filter(([, value]) => value)), page, limit: LIMIT });
  }, [list, defaults, query, page]);

  const filters = Object.fromEntries(Object.keys(defaults).map((name) => [name, params.get(name) ?? defaults[name]]));
  const show = (next) => {
    const all = { ...filters, page: 1, ...next };
    setParams(Object.fromEntries(Object.entries(all).filter(([name, value]) => value !== (name === 'page' ? 1 : defaults[name]))));
  };
  const loaded = useLoad(load);
  return { ...loaded, filters, page, pages: Math.max(1, Math.ceil((loaded.data?.total ?? 0) / LIMIT)), show };
}
