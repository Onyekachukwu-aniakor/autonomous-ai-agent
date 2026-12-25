import { api, call } from './client.js';

export const listCases = (params) => call(api.get('/cases', { params }));
export const getCase = (id) => call(api.get(`/cases/${id}`));
export const takeOverCase = (id) => call(api.post(`/cases/${id}/take-over`));

export const listApprovals = (params) => call(api.get('/approvals', { params }));
export const decideApproval = (id, body) => call(api.post(`/approvals/${id}/decision`, body));

export const listIncidents = (params) => call(api.get('/incidents', { params }));
export const getIncident = (id, params) => call(api.get(`/incidents/${id}`, { params }));
