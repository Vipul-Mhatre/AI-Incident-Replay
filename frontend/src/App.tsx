import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import { Nav } from './components/Nav';
import { ToastProvider } from './components/Toast';
import { Landing } from './pages/Landing';
import { Dashboard } from './pages/Dashboard';
import { IncidentReplay } from './pages/IncidentReplay';
import { Architecture } from './pages/Architecture';

export default function App() {
  return (
    <BrowserRouter>
      <ToastProvider>
        <Nav />
        <Routes>
          <Route path="/" element={<Landing />} />
          <Route path="/incidents" element={<Dashboard />} />
          <Route path="/incidents/:id" element={<IncidentReplay />} />
          <Route path="/architecture" element={<Architecture />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </ToastProvider>
    </BrowserRouter>
  );
}