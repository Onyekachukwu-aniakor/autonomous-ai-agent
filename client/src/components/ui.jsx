// Small pieces shared by the pages.
const BUTTONS = {
  main: 'bg-brand text-on-brand enabled:hover:bg-brand-dark',
  plain: 'border border-line bg-card enabled:hover:border-brand',
  danger: 'border border-bad bg-card text-bad enabled:hover:bg-bad-soft',
};

export function Button({ look = 'main', type = 'button', className = '', ...props }) {
  return <button type={type} className={`cursor-pointer rounded-xl px-4 py-2 font-medium disabled:cursor-default disabled:opacity-60 ${BUTTONS[look]} ${className}`} {...props} />;
}

const TONES = { good: 'bg-good-soft text-good', warn: 'bg-warn-soft text-warn', bad: 'bg-bad-soft text-bad', info: 'bg-info-soft text-info', plain: 'bg-soft text-muted' };
export const Pill = ({ tone = 'plain', children }) => (
  <span className={`inline-flex items-center gap-2 rounded-full px-3 py-1 text-sm font-medium ${TONES[tone]}`}>
    <i aria-hidden="true" className="size-1.5 shrink-0 rounded-full bg-current" />
    {children}
  </span>
);

export const inputStyle = 'mt-1 w-full rounded-xl border border-line bg-card px-3 py-2 disabled:opacity-70';

export const Field = ({ label, hint, ...props }) => (
  <label className="block">
    {label}
    <input className={inputStyle} {...props} />
    {hint && <span className="mt-1 block text-sm text-muted">{hint}</span>}
  </label>
);

export const ErrorText = ({ children }) => (children ? <p role="alert" className="mt-3 text-bad">{children}</p> : null);

export const Card = ({ className = '', ...props }) => <div className={`panel p-4 sm:p-5 ${className}`} {...props} />;

// rows: [label, value] pairs.
export const Details = ({ rows }) => (
  <dl className="grid grid-cols-2 gap-4 sm:grid-cols-4">
    {rows.map(([label, value]) => (
      <div key={label}>
        <dt className="text-sm text-muted">{label}</dt>
        <dd className="font-medium break-words">{value}</dd>
      </div>
    ))}
  </dl>
);

// options: [value, label] pairs.
export const Pills = ({ options, value, onChange }) => (
  <div className="flex flex-wrap gap-2">
    {options.map(([option, label]) => (
      <button
        key={option}
        type="button"
        aria-pressed={value === option}
        onClick={() => onChange(option)}
        className={`cursor-pointer rounded-full border px-3 py-1 text-sm ${value === option ? 'border-brand bg-brand text-on-brand' : 'border-line bg-card hover:border-brand'}`}
      >
        {label}
      </button>
    ))}
  </div>
);

export const Select = ({ label, options, value, onChange }) => (
  <label className="text-sm">
    {label}{' '}
    <select value={value} onChange={(event) => onChange(event.target.value)} className="rounded-xl border border-line bg-card px-2 py-1">
      {options.map(([option, text]) => <option key={option} value={option}>{text}</option>)}
    </select>
  </label>
);

const pagerStyle = 'cursor-pointer text-link underline disabled:cursor-default disabled:opacity-50';

export function Pager({ page, pages, onPage }) {
  if (pages <= 1 && page <= 1) return null;
  return (
    <div className="mt-4 flex items-center gap-4">
      <button type="button" disabled={page <= 1} onClick={() => onPage(page - 1)} className={pagerStyle}>Previous</button>
      <span className="text-sm">Page {page} of {pages}</span>
      <button type="button" disabled={page >= pages} onClick={() => onPage(page + 1)} className={pagerStyle}>Next</button>
    </div>
  );
}

// Loading, error and empty messages, then the rows.
export function List({ data, error, empty, children }) {
  return (
    <>
      <ErrorText>{error}</ErrorText>
      {!data && !error && <p className="mt-6">Loading…</p>}
      {data?.items.length === 0 && <p className="mt-6 text-muted">{empty}</p>}
      {data?.items.length > 0 && <ul className="mt-4 panel divide-y divide-line overflow-hidden">{data.items.map(children)}</ul>}
    </>
  );
}
