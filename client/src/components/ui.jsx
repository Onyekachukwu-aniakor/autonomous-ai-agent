// Small pieces shared by the pages.
const BUTTONS = {
  main: 'bg-brand text-white enabled:hover:bg-brand-dark',
  plain: 'border border-slate-300 bg-white enabled:hover:border-brand',
  danger: 'border border-red-300 bg-white text-red-800 enabled:hover:border-red-700',
};

export function Button({ look = 'main', type = 'button', className = '', ...props }) {
  return <button type={type} className={`cursor-pointer rounded-md px-4 py-2 font-medium disabled:cursor-default disabled:opacity-60 ${BUTTONS[look]} ${className}`} {...props} />;
}

export const inputStyle = 'mt-1 w-full rounded-md border border-slate-300 bg-white px-3 py-2 disabled:bg-slate-100';

export const Field = ({ label, hint, ...props }) => (
  <label className="block">
    {label}
    <input className={inputStyle} {...props} />
    {hint && <span className="mt-1 block text-sm text-slate-600">{hint}</span>}
  </label>
);

export const ErrorText = ({ children }) => (children ? <p role="alert" className="mt-3 text-red-700">{children}</p> : null);

export const Card = ({ className = '', ...props }) => <div className={`rounded-lg border border-slate-200 bg-white p-4 ${className}`} {...props} />;

// rows: [label, value] pairs.
export const Details = ({ rows }) => (
  <dl className="grid grid-cols-2 gap-4 sm:grid-cols-4">
    {rows.map(([label, value]) => (
      <div key={label}>
        <dt className="text-sm text-slate-600">{label}</dt>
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
        className={`cursor-pointer rounded-full border px-3 py-1 text-sm ${value === option ? 'border-brand bg-brand text-white' : 'border-slate-300 bg-white hover:border-brand'}`}
      >
        {label}
      </button>
    ))}
  </div>
);

export const Select = ({ label, options, value, onChange }) => (
  <label className="text-sm">
    {label}{' '}
    <select value={value} onChange={(event) => onChange(event.target.value)} className="rounded-md border border-slate-300 bg-white px-2 py-1">
      {options.map(([option, text]) => <option key={option} value={option}>{text}</option>)}
    </select>
  </label>
);

const pagerStyle = 'cursor-pointer text-brand underline disabled:cursor-default disabled:text-slate-400';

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
      {data?.items.length === 0 && <p className="mt-6 text-slate-600">{empty}</p>}
      {data?.items.length > 0 && <ul className="mt-4 divide-y divide-slate-200 rounded-lg border border-slate-200 bg-white">{data.items.map(children)}</ul>}
    </>
  );
}
