const TEXT = {
  fake: 'Test mode: emails are saved but not sent to anyone.',
  test_address: 'Test mode: every email goes to your test address, not to customers.',
};

export default function EmailNotice({ mode }) {
  if (!TEXT[mode]) return null;
  return <p className="mb-4 rounded-2xl border border-warn bg-warn-soft px-4 py-2 text-sm text-warn">{TEXT[mode]}</p>;
}
