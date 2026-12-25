import { createContext, use } from 'react';

export const WaitingContext = createContext({ reload: () => {} });

// { data, reload }. Call reload() after doing something that changes the counts.
export const useWaiting = () => use(WaitingContext);
