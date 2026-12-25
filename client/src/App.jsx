import { Navigate, Route, Routes } from 'react-router';
import Layout from './components/Layout.jsx';
import RequireLogin from './components/RequireLogin.jsx';
import Login from './pages/Login.jsx';
import NotFound from './pages/NotFound.jsx';
import Status from './pages/Status.jsx';
import Ticket from './pages/Ticket.jsx';
import Tickets from './pages/Tickets.jsx';

export default function App() {
  return (
    <Routes>
      <Route element={<Layout />}>
        <Route index element={<Navigate to="/tickets" replace />} />
        <Route path="login" element={<Login />} />
        <Route path="status" element={<Status />} />
        <Route element={<RequireLogin />}>
          <Route path="tickets" element={<Tickets />} />
          <Route path="tickets/:id" element={<Ticket />} />
        </Route>
        <Route path="*" element={<NotFound />} />
      </Route>
    </Routes>
  );
}
