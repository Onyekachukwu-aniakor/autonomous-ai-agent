import { useState } from 'react';
import { LOOKS, savedLook, showLook } from '../theme.js';

// Three buttons, or a dropdown on a phone, where they would not fit beside the logo.
export default function LookSwitch() {
  const [look, setLook] = useState(savedLook);
  function choose(next) {
    showLook(next, true);
    setLook(next);
  }
  return (
    <>
      <select aria-label="Theme" value={look} onChange={(event) => choose(event.target.value)} className="h-11 cursor-pointer rounded-2xl border border-line bg-card px-2 text-sm font-medium sm:hidden">
        {LOOKS.map(([key, label]) => <option key={key} value={key}>{label}</option>)}
      </select>
      <div role="group" aria-label="Theme" className="hidden rounded-2xl border border-line bg-card p-1 sm:flex">
        {LOOKS.map(([key, label, colour]) => (
          <button
            key={key}
            type="button"
            aria-pressed={look === key}
            onClick={() => choose(key)}
            className={`flex min-h-9 cursor-pointer items-center gap-2 rounded-xl px-3 text-sm font-medium ${look === key ? 'bg-tint text-link' : 'text-muted hover:text-ink'}`}
          >
            <i aria-hidden="true" className="size-4 rounded-full border border-black/20" style={{ background: colour }} />
            {label}
          </button>
        ))}
      </div>
    </>
  );
}
