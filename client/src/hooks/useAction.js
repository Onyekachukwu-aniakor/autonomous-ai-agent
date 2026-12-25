import { useState } from 'react';
import { errorText } from '../api/client.js';

// Runs something the user asked for. run() answers true if it worked.
export function useAction() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function run(work) {
    setBusy(true);
    setError('');
    try {
      await work();
      return true;
    } catch (problem) {
      setError(errorText(problem));
      return false;
    } finally {
      setBusy(false);
    }
  }
  return { busy, error, run };
}
