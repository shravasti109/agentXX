import { FormEvent, useEffect, useState } from 'react';
import { ArrowRight, ShieldCheck, User } from 'lucide-react';
import type { CitizenProfile, SessionUser, UserRole } from '../types.ts';

interface LoginViewProps {
  onLogin: (user: SessionUser) => void;
}

export function LoginView({ onLogin }: LoginViewProps) {
  const [role, setRole] = useState<UserRole>('citizen');
  const [username, setUsername] = useState('maya.patel');
  const [department, setDepartment] = useState('All Municipal Departments');
  const [citizens, setCitizens] = useState<CitizenProfile[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    fetch('/api/citizens')
      .then((r) => r.json())
      .then((data) => {
        if (Array.isArray(data)) setCitizens(data);
      })
      .catch(() => {});
  }, []);

  const handleRoleSwitch = (next: UserRole) => {
    setRole(next);
    setError(null);
    if (next === 'admin') {
      setUsername('r.deshmukh');
    } else {
      setUsername('maya.patel');
    }
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const resp = await fetch('/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ role, username, department }),
      });
      const data = await resp.json();
      if (!resp.ok) {
        setError(data.error || 'Unable to sign in.');
      } else {
        onLogin(data as SessionUser);
      }
    } catch {
      setError('Connection failed. Please retry.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen w-full grid lg:grid-cols-12 items-stretch bg-white">
      {/* Left Documentary Aerial Panel */}
      <div className="relative lg:col-span-7 min-h-[300px] lg:min-h-screen overflow-hidden bg-slate-900">
        <img
          src="/src/assets/images/login_civic_aerial_1797722949472.jpg"
          alt="Aerial view of modern city road grid"
          referrerPolicy="no-referrer"
          className="absolute inset-0 w-full h-full object-cover"
        />
        <div className="absolute inset-0 bg-gradient-to-t from-slate-950/90 via-slate-950/45 to-slate-950/20" />

        <div className="relative z-10 h-full flex flex-col justify-between p-8 lg:p-12 text-white">
          <div className="flex items-center justify-between">
            <span className="font-display text-xl font-bold tracking-tight whitespace-nowrap">
              CivicResolve
            </span>
          </div>

          <div className="max-w-xl space-y-5">
            <h1 className="font-display text-3xl lg:text-5xl font-bold tracking-tight leading-[1.08] [text-wrap:balance]">
              Evidence-driven civic accountability for citizens and cities.
            </h1>
            <p className="text-sm lg:text-base text-slate-200 leading-relaxed max-w-lg">
              Satellite-verified photo evidence, instant Laya &amp; Lava AI triage, automatic face and license plate redaction, fraud trust scoring, and live 5-day SLA accountability.
            </p>

            <div className="pt-4 grid grid-cols-3 gap-6 border-t border-white/20 text-xs">
              <div>
                <div className="font-mono text-lg font-semibold tabular-nums text-white">5 Days</div>
                <div className="text-slate-300 mt-0.5">Admin SLA before deduction</div>
              </div>
              <div>
                <div className="font-mono text-lg font-semibold tabular-nums text-white">Satellite</div>
                <div className="text-slate-300 mt-0.5">Google Maps verification</div>
              </div>
              <div>
                <div className="font-mono text-lg font-semibold tabular-nums text-white">Auto-Blur</div>
                <div className="text-slate-300 mt-0.5">Faces &amp; license plates</div>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Right Portal Login Panel */}
      <div className="lg:col-span-5 flex flex-col justify-center px-6 py-12 sm:px-12 lg:px-16 bg-white">
        <div className="w-full max-w-md mx-auto space-y-8">
          <div className="space-y-2">
            <h2 className="font-display text-2xl font-bold tracking-tight text-slate-900">
              Sign in to CivicResolve
            </h2>
            <p className="text-sm text-slate-600">
              Choose the Citizen Portal to submit and track complaints, or the Admin Portal to manage SLAs, fraud reviews, and departments.
            </p>
          </div>

          {/* Role Switcher */}
          <div className="grid grid-cols-2 gap-1 p-1 bg-slate-100 rounded-lg border border-slate-200">
            <button
              type="button"
              onClick={() => handleRoleSwitch('citizen')}
              className={`flex items-center justify-center gap-2 py-2.5 px-3 text-sm font-medium rounded-md transition-colors whitespace-nowrap ${
                role === 'citizen'
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <User className="w-4 h-4" />
              Citizen Portal
            </button>
            <button
              type="button"
              onClick={() => handleRoleSwitch('admin')}
              className={`flex items-center justify-center gap-2 py-2.5 px-3 text-sm font-medium rounded-md transition-colors whitespace-nowrap ${
                role === 'admin'
                  ? 'bg-slate-900 text-white shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <ShieldCheck className="w-4 h-4" />
              Admin Portal
            </button>
          </div>

          <form onSubmit={handleSubmit} className="space-y-5">
            <div className="space-y-1.5">
              <label htmlFor="username" className="block text-xs font-semibold text-slate-700">
                {role === 'admin' ? 'Officer or Admin Username' : 'Citizen Username'}
              </label>
              <input
                id="username"
                type="text"
                required
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                placeholder={role === 'admin' ? 'e.g. r.deshmukh' : 'e.g. maya.patel'}
                className="w-full px-3.5 py-2.5 text-sm text-slate-900 bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600 focus:border-blue-600"
              />
            </div>

            {role === 'admin' && (
              <div className="space-y-1.5">
                <label htmlFor="department" className="block text-xs font-semibold text-slate-700">
                  Assigned Department
                </label>
                <select
                  id="department"
                  value={department}
                  onChange={(e) => setDepartment(e.target.value)}
                  className="w-full px-3.5 py-2.5 text-sm text-slate-900 bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                >
                  <option>All Municipal Departments</option>
                  <option>Roads &amp; Public Works</option>
                  <option>Water &amp; Roads Joint Taskforce</option>
                  <option>Stormwater &amp; Drainage</option>
                  <option>Water Supply Board</option>
                  <option>Municipal Sanitation</option>
                </select>
              </div>
            )}

            {error && (
              <div role="alert" className="px-3 py-2 text-xs text-red-700 bg-red-50 border border-red-200 rounded-lg">
                {error}
              </div>
            )}

            <button
              type="submit"
              disabled={loading}
              className="w-full flex items-center justify-center gap-2 py-2.5 px-4 text-sm font-semibold text-white bg-blue-700 hover:bg-blue-800 disabled:bg-blue-400 rounded-lg transition-colors whitespace-nowrap"
            >
              {loading
                ? 'Signing in...'
                : role === 'admin'
                  ? 'Enter Admin Command Portal'
                  : 'Enter Citizen Portal'}
              <ArrowRight className="w-4 h-4" />
            </button>
          </form>

          {role === 'citizen' && citizens.length > 0 && (
            <div className="pt-6 border-t border-slate-200 space-y-3">
              <div className="text-xs font-semibold text-slate-500">
                Existing Citizen Profiles (test trust score weighting)
              </div>
              <div className="divide-y divide-slate-100 border border-slate-200 rounded-lg overflow-hidden">
                {citizens.map((c) => (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => setUsername(c.username)}
                    className={`w-full flex items-center justify-between px-3.5 py-2.5 text-left text-xs transition-colors hover:bg-slate-50 ${
                      username === c.username ? 'bg-blue-50/60' : 'bg-white'
                    }`}
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      {c.redDotFlagged && (
                        <span
                          className="w-2.5 h-2.5 rounded-full bg-red-600 shrink-0"
                          title="Flagged fraud history"
                        />
                      )}
                      <span className="font-medium text-slate-900 truncate">{c.username}</span>
                      {c.redDotFlagged && (
                        <span className="text-[11px] font-medium text-red-700 whitespace-nowrap">
                          Fraud History
                        </span>
                      )}
                    </div>
                    <span className="font-mono text-[11px] text-slate-600 tabular-nums whitespace-nowrap">
                      {Math.round(c.trustScore * 100)}% trust
                    </span>
                  </button>
                ))}
              </div>
            </div>
          )}

          <p className="text-[11px] text-slate-500 leading-relaxed">
            Google Maps features are subject to the{' '}
            <a
              href="https://cloud.google.com/maps-platform/terms"
              target="_blank"
              rel="noopener noreferrer"
              className="underline hover:text-slate-700"
            >
              Google Maps Platform Terms of Service
            </a>
            .
          </p>
        </div>
      </div>
    </div>
  );
}
