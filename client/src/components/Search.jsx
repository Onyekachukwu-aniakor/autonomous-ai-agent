import { Button } from './ui.jsx';

// `value` is what the list shows now. The key makes the box follow it, for example
// after going back.
export default function Search({ value, hint, onSearch }) {
  function submit(event) {
    event.preventDefault();
    onSearch(event.currentTarget.elements.search.value.trim());
  }
  return (
    <form key={value} role="search" onSubmit={submit} className="mb-4 flex flex-wrap items-center gap-3">
      <input
        type="search"
        name="search"
        defaultValue={value}
        minLength={2}
        maxLength={100}
        aria-label={hint}
        placeholder={hint}
        className="min-w-0 flex-1 basis-60 rounded-md border border-slate-300 bg-white px-3 py-2"
      />
      <Button type="submit" look="plain">Search</Button>
      {value && <button type="button" onClick={() => onSearch('')} className="cursor-pointer text-brand underline">Clear</button>}
    </form>
  );
}
