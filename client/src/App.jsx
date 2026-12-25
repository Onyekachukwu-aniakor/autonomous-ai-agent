import { Navigate, Route, Routes } from 'react-router';
import Layout from './components/Layout.jsx';
import RequireAdmin from './components/RequireAdmin.jsx';
import RequireLogin from './components/RequireLogin.jsx';
import Account from './pages/Account.jsx';
import AddOrders from './pages/AddOrders.jsx';
import Approvals from './pages/Approvals.jsx';
import Case from './pages/Case.jsx';
import Cases from './pages/Cases.jsx';
import Customer from './pages/Customer.jsx';
import Customers from './pages/Customers.jsx';
import Incident from './pages/Incident.jsx';
import Incidents from './pages/Incidents.jsx';
import Login from './pages/Login.jsx';
import NotFound from './pages/NotFound.jsx';
import Results from './pages/Results.jsx';
import Settings from './pages/Settings.jsx';
import Staff from './pages/Staff.jsx';
import Status from './pages/Status.jsx';
import Ticket from './pages/Ticket.jsx';
import Tickets from './pages/Tickets.jsx';

export default function App() {
  return (
    <Routes>
      <Route element={<Layout />}>
        <Route index element={<Navigate to="/approvals" replace />} />
        <Route path="login" element={<Login />} />
        <Route path="status" element={<Status />} />
        <Route element={<RequireLogin />}>
          <Route path="approvals" element={<Approvals />} />
          <Route path="tickets" element={<Tickets />} />
          <Route path="tickets/:id" element={<Ticket />} />
          <Route path="cases" element={<Cases />} />
          <Route path="cases/:id" element={<Case />} />
          <Route path="customers" element={<Customers />} />
          <Route path="customers/:id" element={<Customer />} />
          <Route path="incidents" element={<Incidents />} />
          <Route path="incidents/:id" element={<Incident />} />
          <Route path="results" element={<Results />} />
          <Route path="settings" element={<Settings />} />
          <Route path="account" element={<Account />} />
          <Route element={<RequireAdmin />}>
            <Route path="add-orders" element={<AddOrders />} />
            <Route path="staff" element={<Staff />} />
          </Route>
        </Route>
        <Route path="*" element={<NotFound />} />
      </Route>
    </Routes>
  );
}
