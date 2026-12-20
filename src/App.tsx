import { useCallback, useEffect, useState } from 'react';
import { AdminPortal } from './components/AdminPortal.tsx';
import { CitizenPortal } from './components/CitizenPortal.tsx';
import { LoginView } from './components/LoginView.tsx';
import type {
  AgentTraceRun,
  AuditLogEntry,
  CitizenProfile,
  Complaint,
  SessionUser,
} from './types.ts';

export default function App() {
  const [user, setUser] = useState<SessionUser | null>(() => {
    try {
      const saved = sessionStorage.getItem('civicresolve_user');
      return saved ? (JSON.parse(saved) as SessionUser) : null;
    } catch {
      return null;
    }
  });

  const [complaints, setComplaints] = useState<Complaint[]>([]);
  const [citizens, setCitizens] = useState<CitizenProfile[]>([]);
  const [auditLogs, setAuditLogs] = useState<AuditLogEntry[]>([]);
  const [traces, setTraces] = useState<AgentTraceRun[]>([]);
  const [quotaBanner, setQuotaBanner] = useState(false);

  // Listen for Google Maps Platform Demo Key quota/auth events
  useEffect(() => {
    const handler = () => setQuotaBanner(true);
    window.addEventListener('gmp-quota-exceeded', handler);
    return () => window.removeEventListener('gmp-quota-exceeded', handler);
  }, []);

  const refreshData = useCallback(async () => {
    try {
      const [cRes, citRes, aRes, tRes] = await Promise.all([
        fetch('/api/complaints'),
        fetch('/api/citizens'),
        fetch('/api/audit'),
        fetch('/api/traces'),
      ]);
      if (cRes.ok) setComplaints(await cRes.json());
      if (citRes.ok) setCitizens(await citRes.json());
      if (aRes.ok) setAuditLogs(await aRes.json());
      if (tRes.ok) setTraces(await tRes.json());
    } catch {
      // Offline mode keeps existing state intact
    }
  }, []);

  useEffect(() => {
    void refreshData();
  }, [refreshData]);

  const handleLogin = (session: SessionUser) => {
    setUser(session);
    sessionStorage.setItem('civicresolve_user', JSON.stringify(session));
    void refreshData();
  };

  const handleLogout = () => {
    setUser(null);
    sessionStorage.removeItem('civicresolve_user');
  };

  const handleUpdateCitizen = (profile: CitizenProfile) => {
    setUser((prev) => {
      if (!prev) return prev;
      const next = { ...prev, citizenProfile: profile };
      sessionStorage.setItem('civicresolve_user', JSON.stringify(next));
      return next;
    });
  };

  return (
    <>
      {quotaBanner && (
        <div className="bg-amber-50 border-b border-amber-200 text-amber-900 px-4 py-2.5 text-xs md:text-sm text-center sticky top-0 z-50 shadow-sm flex items-center justify-center gap-4">
          <span>
            Google Maps Platform quota reached. If you are the app owner, visit{' '}
            <a
              href="https://developers.google.com/maps/ai/ai-studio?utm_campaign=gmp_mcp_codeassist_v1_aistudio#quota_exceeded_errors"
              target="_blank"
              rel="noopener noreferrer"
              className="underline font-semibold text-amber-950 hover:text-amber-800"
            >
              maps developer site
            </a>{' '}
            for instructions to update your account.
          </span>
          <button
            type="button"
            onClick={() => setQuotaBanner(false)}
            className="text-xs font-semibold text-amber-900 hover:underline whitespace-nowrap"
          >
            Dismiss
          </button>
        </div>
      )}

      {!user ? (
        <LoginView onLogin={handleLogin} />
      ) : user.role === 'citizen' ? (
        <CitizenPortal
          user={user}
          complaints={complaints}
          onRefresh={refreshData}
          onLogout={handleLogout}
          onUpdateCitizen={handleUpdateCitizen}
        />
      ) : (
        <AdminPortal
          user={user}
          complaints={complaints}
          citizens={citizens}
          auditLogs={auditLogs}
          traces={traces}
          onRefresh={refreshData}
          onLogout={handleLogout}
        />
      )}
    </>
  );
}
