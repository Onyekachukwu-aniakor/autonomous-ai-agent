import { useCallback, useState } from 'react';
import { Link, useParams } from 'react-router';
import { getIncident } from '../api/cases.js';
import CaseRow from '../components/CaseRow.jsx';
import { Card, Details, ErrorText, List, Pager } from '../components/ui.jsx';
import { dateTime, words } from '../format.js';
import { useLoad } from '../hooks/useLoad.js';
import { CAUSES } from '../labels.js';

const LIMIT = 20;

export default function Incident() {
  const { id } = useParams();
  const [page, setPage] = useState(1);
  const load = useCallback(() => getIncident(id, { page, limit: LIMIT }), [id, page]);
  const { data, error } = useLoad(load);

  if (!data) return error ? <ErrorText>{error}</ErrorText> : <p>Loading…</p>;
  const { incident, cases } = data;
  return (
    <section>
      <Link to="/incidents" className="text-brand underline">All incidents</Link>
      <h1 className="my-4 text-xl font-semibold">{CAUSES[incident.cause]} in {incident.location}</h1>
      <Card>
        <Details rows={[['Status', words(incident.status)], ['Carrier', incident.carrier], ['Parcels', cases.total], incident.closedAt ? ['Closed', dateTime(incident.closedAt)] : ['Found', dateTime(incident.createdAt)]]} />
        <p className="mt-4">{incident.summary ? `What the agent found: ${incident.summary}` : 'The agent has not finished looking into this yet.'}</p>
      </Card>
      <h2 className="mt-8 text-lg font-semibold">Affected cases</h2>
      <List data={cases} error={error} empty="No cases.">{(item) => <CaseRow key={item._id} delayCase={item} />}</List>
      <Pager page={page} pages={Math.max(1, Math.ceil(cases.total / LIMIT))} onPage={setPage} />
    </section>
  );
}
