import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  Calendar,
  CheckCircle2,
  CreditCard,
  LogOut,
  RefreshCw,
  Tractor,
  Users,
  Wrench,
} from 'lucide-react';
import { apiFetch, ApiError } from './services/api';
import type {
  AuthUser,
  Booking,
  Equipment,
  EquipmentType,
  Farmer,
  Invoice,
  Job,
  Operator,
  OverviewReport,
  Village,
} from './types';

type Tab = 'dashboard' | 'farmers' | 'bookings' | 'operator' | 'billing' | 'tools';

export function App() {
  const [user, setUser] = useState<AuthUser | null>(() => {
    const saved = localStorage.getItem('dharti_auth');
    return saved ? JSON.parse(saved) : null;
  });
  const [phone, setPhone] = useState('9826000001');
  const [password, setPassword] = useState('dharti123');
  const [loginError, setLoginError] = useState('');

  const [tab, setTab] = useState<Tab>('dashboard');
  const [loading, setLoading] = useState(false);
  const [lastUpdated, setLastUpdated] = useState<string>('');
  const [banner, setBanner] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const [overview, setOverview] = useState<OverviewReport | null>(null);
  const [villages, setVillages] = useState<Village[]>([]);
  const [farmers, setFarmers] = useState<Farmer[]>([]);
  const [eqTypes, setEqTypes] = useState<EquipmentType[]>([]);
  const [equipment, setEquipment] = useState<Equipment[]>([]);
  const [operators, setOperators] = useState<Operator[]>([]);
  const [bookings, setBookings] = useState<Booking[]>([]);
  const [jobs, setJobs] = useState<Job[]>([]);
  const [invoices, setInvoices] = useState<Invoice[]>([]);

  // Forms
  const [farmerName, setFarmerName] = useState('');
  const [farmerPhone, setFarmerPhone] = useState('');
  const [farmerVillage, setFarmerVillage] = useState('');
  const [fieldLabel, setFieldLabel] = useState('Main Plot');
  const [fieldAcres, setFieldAcres] = useState('3.5');

  const [bkFarmer, setBkFarmer] = useState('');
  const [bkField, setBkField] = useState('');
  const [bkType, setBkType] = useState('');
  const [bkEquip, setBkEquip] = useState('');
  const [bkOp, setBkOp] = useState('');
  const [bkStart, setBkStart] = useState(() => new Date(Date.now() + 3600000).toISOString().slice(0, 16));
  const [bkEnd, setBkEnd] = useState(() => new Date(Date.now() + 10800000).toISOString().slice(0, 16));

  const token = user?.access_token;

  async function loadAll() {
    if (!token) return;
    setLoading(true);
    try {
      const [ov, vil, frm, eqt, eq, ops, bks, jbs, invs] = await Promise.all([
        apiFetch<OverviewReport>('/reports/overview', {}, token),
        apiFetch<Village[]>('/villages', {}, token),
        apiFetch<Farmer[]>('/farmers', {}, token),
        apiFetch<EquipmentType[]>('/equipment-types', {}, token),
        apiFetch<Equipment[]>('/equipment', {}, token),
        apiFetch<Operator[]>('/operators', {}, token),
        apiFetch<Booking[]>('/bookings', {}, token),
        apiFetch<Job[]>('/jobs', {}, token),
        apiFetch<Invoice[]>('/invoices', {}, token),
      ]);
      setOverview(ov);
      setVillages(vil);
      setFarmers(frm);
      setEqTypes(eqt);
      setEquipment(eq);
      setOperators(ops);
      setBookings(bks);
      setJobs(jbs);
      setInvoices(invs);
      if (vil.length && !farmerVillage) setFarmerVillage(vil[0].id);
      if (frm.length && !bkFarmer) {
        setBkFarmer(frm[0].id);
        if (frm[0].fields.length) setBkField(frm[0].fields[0].id);
      }
      if (eqt.length && !bkType) setBkType(eqt[0].id);
      if (eq.length && !bkEquip) setBkEquip(eq[0].id);
      if (ops.length && !bkOp) setBkOp(ops[0].id);
      setLastUpdated(new Date().toLocaleTimeString());
    } catch (err: any) {
      setBanner({ type: 'error', text: err.message || 'Failed to load data' });
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    if (token) {
      loadAll();
      const timer = setInterval(loadAll, 20000);
      return () => clearInterval(timer);
    }
  }, [token]);

  async function handleLogin(e: React.FormEvent) {
    e.preventDefault();
    setLoginError('');
    try {
      const data = await apiFetch<AuthUser>('/auth/login', {
        method: 'POST',
        body: JSON.stringify({ phone, password }),
      });
      localStorage.setItem('dharti_auth', JSON.stringify(data));
      setUser(data);
    } catch (err: any) {
      setLoginError(err.message || 'Login failed');
    }
  }

  function handleLogout() {
    localStorage.removeItem('dharti_auth');
    setUser(null);
  }

  async function handleCreateFarmer(e: React.FormEvent) {
    e.preventDefault();
    try {
      const created = await apiFetch<Farmer>(
        '/farmers',
        {
          method: 'POST',
          body: JSON.stringify({
            name: farmerName,
            phone: farmerPhone,
            village_id: farmerVillage,
            preferred_language: 'hi',
          }),
        },
        token
      );
      await apiFetch(
        `/farmers/${created.id}/fields`,
        {
          method: 'POST',
          body: JSON.stringify({
            label: fieldLabel,
            area_acres: Number(fieldAcres),
            original_unit: 'acre',
          }),
        },
        token
      );
      setFarmerName('');
      setFarmerPhone('');
      setBanner({ type: 'success', text: `Farmer ${created.name} & field (${fieldAcres} acres) saved.` });
      loadAll();
    } catch (err: any) {
      setBanner({ type: 'error', text: err.message });
    }
  }

  async function handleCreateBooking(e: React.FormEvent) {
    e.preventDefault();
    try {
      const bk = await apiFetch<Booking>(
        '/bookings',
        {
          method: 'POST',
          body: JSON.stringify({
            farmer_id: bkFarmer,
            field_id: bkField,
            equipment_type_id: bkType,
            equipment_id: bkEquip || null,
            operator_id: bkOp || null,
            start_at: new Date(bkStart).toISOString(),
            end_at: new Date(bkEnd).toISOString(),
            travel_buffer_minutes: 30,
          }),
        },
        token
      );
      setBanner({
        type: 'success',
        text: `Booking confirmed! Queue #${bk.queue_position ?? 1} (${bk.status}).`,
      });
      loadAll();
    } catch (err: any) {
      if (err instanceof ApiError && err.status === 409) {
        const nextAt = err.details?.next_available_at
          ? ` Next available: ${new Date(String(err.details.next_available_at)).toLocaleString()}`
          : '';
        setBanner({ type: 'error', text: `Conflict (${err.code}): ${err.message}${nextAt}` });
      } else {
        setBanner({ type: 'error', text: err.message });
      }
    }
  }

  async function handleStartJob(bookingId: string) {
    const meter = window.prompt('Enter start hour meter reading:', '1200');
    if (!meter) return;
    try {
      await apiFetch(`/jobs/${bookingId}/start`, {
        method: 'POST',
        body: JSON.stringify({ start_meter: Number(meter) }),
      }, token);
      setBanner({ type: 'success', text: 'Job started.' });
      loadAll();
    } catch (err: any) {
      setBanner({ type: 'error', text: err.message });
    }
  }

  async function handleCompleteJob(bookingId: string) {
    const endMeter = window.prompt('Enter end hour meter reading:', '1203.5');
    const acres = window.prompt('Enter measured area (acres):', '3.5');
    if (!endMeter || !acres) return;
    try {
      await apiFetch(`/jobs/${bookingId}/complete`, {
        method: 'POST',
        body: JSON.stringify({
          end_meter: Number(endMeter),
          measured_area_acres: Number(acres),
        }),
      }, token);
      await apiFetch(`/jobs/${bookingId}/confirmation`, {
        method: 'POST',
        body: JSON.stringify({ note: 'Confirmed by farmer on field' }),
      }, token);
      setBanner({ type: 'success', text: 'Job completed & farmer confirmed.' });
      loadAll();
    } catch (err: any) {
      setBanner({ type: 'error', text: err.message });
    }
  }

  async function handleGenerateInvoice(jobId: string) {
    try {
      const inv = await apiFetch<Invoice>(`/invoices/from-job/${jobId}`, { method: 'POST' }, token);
      setBanner({ type: 'success', text: `Invoice ${inv.invoice_number} generated for ₹${inv.total_amount}.` });
      loadAll();
    } catch (err: any) {
      setBanner({ type: 'error', text: err.message });
    }
  }

  async function handlePayInvoice(invoiceId: string, balance: number) {
    const amt = window.prompt(`Enter payment amount (Balance ₹${balance}):`, String(balance));
    if (!amt) return;
    try {
      await apiFetch(`/invoices/${invoiceId}/payments`, {
        method: 'POST',
        body: JSON.stringify({
          amount: Number(amt),
          method: 'UPI',
          reference: `UPI-${Date.now()}`,
          idempotency_key: `pay-${invoiceId}-${Date.now()}`,
        }),
      }, token);
      setBanner({ type: 'success', text: `Payment of ₹${amt} recorded.` });
      loadAll();
    } catch (err: any) {
      setBanner({ type: 'error', text: err.message });
    }
  }

  async function handleReportBreakdown(eqId: string) {
    const desc = window.prompt('Describe breakdown / service issue:', 'Hydraulic pipe leak');
    if (!desc) return;
    try {
      await apiFetch('/maintenance', {
        method: 'POST',
        body: JSON.stringify({ equipment_id: eqId, description: desc, cost: 1500, mark_unavailable: true }),
      }, token);
      setBanner({ type: 'success', text: 'Breakdown reported and machine marked MAINTENANCE.' });
      loadAll();
    } catch (err: any) {
      setBanner({ type: 'error', text: err.message });
    }
  }

  if (!user) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-emerald-950 p-4">
        <div className="w-full max-w-md bg-white rounded-2xl shadow-xl p-8">
          <div className="flex items-center gap-3 mb-6">
            <div className="p-3 bg-emerald-100 text-emerald-700 rounded-xl">
              <Tractor className="w-7 h-7" />
            </div>
            <div>
              <h1 className="text-xl font-bold text-slate-900">Dharti Agri Rentals</h1>
              <p className="text-sm text-slate-500">Indore Farm Equipment Operations</p>
            </div>
          </div>

          {loginError && (
            <div className="mb-4 p-3 rounded-lg bg-red-50 text-red-700 text-sm border border-red-200">
              {loginError}
            </div>
          )}

          <form onSubmit={handleLogin} className="space-y-4">
            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1">Phone</label>
              <input
                type="text"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                className="w-full px-3 py-2 border rounded-lg focus:ring-2 focus:ring-emerald-500 outline-none"
                required
              />
            </div>
            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1">Password</label>
              <input
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="w-full px-3 py-2 border rounded-lg focus:ring-2 focus:ring-emerald-500 outline-none"
                required
              />
            </div>
            <button
              type="submit"
              className="w-full py-2.5 bg-emerald-600 hover:bg-emerald-700 text-white font-semibold rounded-lg transition"
            >
              Sign In
            </button>
          </form>

          <div className="mt-6 pt-4 border-t text-xs text-slate-500 space-y-1">
            <p className="font-semibold text-slate-700">Demo Accounts (password: dharti123):</p>
            <div className="flex gap-2 flex-wrap">
              <button type="button" onClick={() => setPhone('9826000001')} className="px-2 py-1 bg-slate-100 rounded hover:bg-slate-200">
                Owner/Manager (9826000001)
              </button>
              <button type="button" onClick={() => setPhone('9826000002')} className="px-2 py-1 bg-slate-100 rounded hover:bg-slate-200">
                Operator (9826000002)
              </button>
              <button type="button" onClick={() => setPhone('9826000003')} className="px-2 py-1 bg-slate-100 rounded hover:bg-slate-200">
                Finance (9826000003)
              </button>
            </div>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen flex flex-col">
      <header className="bg-emerald-900 text-white px-6 py-3 flex items-center justify-between shadow">
        <div className="flex items-center gap-3">
          <Tractor className="w-6 h-6 text-emerald-300" />
          <span className="font-bold text-lg">Dharti Agri Rentals</span>
          <span className="text-xs bg-emerald-800 px-2 py-0.5 rounded-full uppercase tracking-wide">
            {user.role}
          </span>
        </div>
        <div className="flex items-center gap-4 text-sm">
          <span className="text-emerald-200 hidden sm:inline">Updated: {lastUpdated || '—'}</span>
          <button onClick={loadAll} className="p-1.5 hover:bg-emerald-800 rounded-lg" title="Refresh">
            <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
          </button>
          <span>{user.user_name}</span>
          <button onClick={handleLogout} className="flex items-center gap-1 bg-emerald-800 hover:bg-emerald-700 px-3 py-1.5 rounded-lg">
            <LogOut className="w-4 h-4" /> Logout
          </button>
        </div>
      </header>

      <nav className="bg-white border-b px-6 flex gap-2 overflow-x-auto">
        {(
          [
            ['dashboard', 'Dashboard', Tractor],
            ['farmers', 'Farmers & Fields', Users],
            ['bookings', 'Bookings & Schedule', Calendar],
            ['operator', 'Operator Jobs', CheckCircle2],
            ['billing', 'Billing & Dues', CreditCard],
            ['tools', 'Fleet & Maintenance', Wrench],
          ] as const
        ).map(([id, label, Icon]) => (
          <button
            key={id}
            onClick={() => setTab(id)}
            className={`flex items-center gap-2 px-4 py-3 text-sm font-medium border-b-2 whitespace-nowrap ${
              tab === id ? 'border-emerald-600 text-emerald-700' : 'border-transparent text-slate-600 hover:text-slate-900'
            }`}
          >
            <Icon className="w-4 h-4" />
            {label}
          </button>
        ))}
      </nav>

      <main className="flex-1 max-w-7xl w-full mx-auto p-6 space-y-6">
        {banner && (
          <div
            className={`p-4 rounded-xl border flex items-center justify-between ${
              banner.type === 'success'
                ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                : 'bg-red-50 border-red-200 text-red-800'
            }`}
          >
            <div className="flex items-center gap-2 text-sm font-medium">
              {banner.type === 'error' && <AlertTriangle className="w-4 h-4 shrink-0" />}
              <span>{banner.text}</span>
            </div>
            <button onClick={() => setBanner(null)} className="text-xs underline ml-4">Dismiss</button>
          </div>
        )}

        {tab === 'dashboard' && overview && (
          <div className="space-y-6">
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              <div className="bg-white p-5 rounded-xl border shadow-sm">
                <p className="text-xs text-slate-500 uppercase font-semibold">Total Revenue</p>
                <p className="text-2xl font-bold text-slate-900 mt-1">₹{overview.total_revenue}</p>
                <p className="text-xs text-emerald-600 mt-1">Collected: ₹{overview.total_collected}</p>
              </div>
              <div className="bg-white p-5 rounded-xl border shadow-sm">
                <p className="text-xs text-slate-500 uppercase font-semibold">Outstanding Dues</p>
                <p className="text-2xl font-bold text-amber-600 mt-1">₹{overview.outstanding_dues}</p>
                <p className="text-xs text-slate-500 mt-1">Running Cost: ₹{overview.total_running_cost}</p>
              </div>
              <div className="bg-white p-5 rounded-xl border shadow-sm">
                <p className="text-xs text-slate-500 uppercase font-semibold">Fleet Availability</p>
                <p className="text-2xl font-bold text-slate-900 mt-1">
                  {overview.available_equipment} / {overview.total_equipment}
                </p>
                <p className="text-xs text-slate-500 mt-1">Active Bookings: {overview.active_bookings}</p>
              </div>
              <div className="bg-white p-5 rounded-xl border shadow-sm">
                <p className="text-xs text-slate-500 uppercase font-semibold">Pending Enquiries</p>
                <p className="text-2xl font-bold text-slate-900 mt-1">{overview.pending_enquiries}</p>
              </div>
            </div>

            <div className="bg-white p-5 rounded-xl border shadow-sm">
              <h2 className="font-semibold text-slate-800 mb-3">Village-wise Outstanding Dues</h2>
              {overview.village_dues.length === 0 ? (
                <p className="text-sm text-slate-500">No outstanding dues recorded yet.</p>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  {overview.village_dues.map((v) => (
                    <div key={v.village} className="p-3 bg-slate-50 rounded-lg border flex justify-between">
                      <span className="font-medium text-sm">{v.village}</span>
                      <span className="font-semibold text-sm text-amber-700">₹{v.due_amount}</span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}

        {tab === 'farmers' && (
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
            <form onSubmit={handleCreateFarmer} className="bg-white p-5 rounded-xl border shadow-sm space-y-3 h-fit">
              <h2 className="font-semibold text-slate-800">Register Farmer & Field</h2>
              <input
                placeholder="Farmer Name"
                value={farmerName}
                onChange={(e) => setFarmerName(e.target.value)}
                className="w-full px-3 py-2 border rounded-lg text-sm"
                required
              />
              <input
                placeholder="Phone (10 digits)"
                value={farmerPhone}
                onChange={(e) => setFarmerPhone(e.target.value)}
                className="w-full px-3 py-2 border rounded-lg text-sm"
                required
              />
              <select
                value={farmerVillage}
                onChange={(e) => setFarmerVillage(e.target.value)}
                className="w-full px-3 py-2 border rounded-lg text-sm"
              >
                {villages.map((v) => (
                  <option key={v.id} value={v.id}>{v.name} ({v.district})</option>
                ))}
              </select>
              <div className="grid grid-cols-2 gap-2">
                <input
                  placeholder="Field Label"
                  value={fieldLabel}
                  onChange={(e) => setFieldLabel(e.target.value)}
                  className="px-3 py-2 border rounded-lg text-sm"
                  required
                />
                <input
                  type="number"
                  step="0.1"
                  placeholder="Area (Acres)"
                  value={fieldAcres}
                  onChange={(e) => setFieldAcres(e.target.value)}
                  className="px-3 py-2 border rounded-lg text-sm"
                  required
                />
              </div>
              <button type="submit" className="w-full py-2 bg-emerald-600 text-white rounded-lg text-sm font-medium">
                Save Farmer
              </button>
            </form>

            <div className="lg:col-span-2 bg-white p-5 rounded-xl border shadow-sm">
              <h2 className="font-semibold text-slate-800 mb-3">Registered Farmers ({farmers.length})</h2>
              <div className="space-y-2">
                {farmers.map((f) => (
                  <div key={f.id} className="p-3 border rounded-lg flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                    <div>
                      <p className="font-medium text-sm">{f.name} <span className="text-slate-500">({f.phone})</span></p>
                      <p className="text-xs text-slate-500">
                        Fields: {f.fields.map((fl) => `${fl.label} (${fl.area_acres} ac)`).join(', ') || 'None'}
                      </p>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}

        {tab === 'bookings' && (
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
            <form onSubmit={handleCreateBooking} className="bg-white p-5 rounded-xl border shadow-sm space-y-3 h-fit">
              <h2 className="font-semibold text-slate-800">New Booking (Conflict-Safe)</h2>
              <select
                value={bkFarmer}
                onChange={(e) => {
                  setBkFarmer(e.target.value);
                  const found = farmers.find((f) => f.id === e.target.value);
                  if (found?.fields.length) setBkField(found.fields[0].id);
                }}
                className="w-full px-3 py-2 border rounded-lg text-sm"
              >
                {farmers.map((f) => (
                  <option key={f.id} value={f.id}>{f.name}</option>
                ))}
              </select>
              <select value={bkField} onChange={(e) => setBkField(e.target.value)} className="w-full px-3 py-2 border rounded-lg text-sm">
                {(farmers.find((f) => f.id === bkFarmer)?.fields || []).map((fl) => (
                  <option key={fl.id} value={fl.id}>{fl.label} ({fl.area_acres} ac)</option>
                ))}
              </select>
              <select value={bkType} onChange={(e) => setBkType(e.target.value)} className="w-full px-3 py-2 border rounded-lg text-sm">
                {eqTypes.map((t) => (
                  <option key={t.id} value={t.id}>{t.name} (₹{t.default_rate}/{t.billing_basis})</option>
                ))}
              </select>
              <select value={bkEquip} onChange={(e) => setBkEquip(e.target.value)} className="w-full px-3 py-2 border rounded-lg text-sm">
                {equipment.map((eq) => (
                  <option key={eq.id} value={eq.id}>{eq.asset_code} - {eq.name} [{eq.status}]</option>
                ))}
              </select>
              <select value={bkOp} onChange={(e) => setBkOp(e.target.value)} className="w-full px-3 py-2 border rounded-lg text-sm">
                {operators.map((op) => (
                  <option key={op.id} value={op.id}>{op.name}</option>
                ))}
              </select>
              <input type="datetime-local" value={bkStart} onChange={(e) => setBkStart(e.target.value)} className="w-full px-3 py-2 border rounded-lg text-sm" required />
              <input type="datetime-local" value={bkEnd} onChange={(e) => setBkEnd(e.target.value)} className="w-full px-3 py-2 border rounded-lg text-sm" required />
              <button type="submit" className="w-full py-2 bg-emerald-600 text-white rounded-lg text-sm font-medium">
                Create Booking
              </button>
            </form>

            <div className="lg:col-span-2 bg-white p-5 rounded-xl border shadow-sm">
              <h2 className="font-semibold text-slate-800 mb-3">Schedule & Queue ({bookings.length})</h2>
              <div className="space-y-2">
                {bookings.map((b) => (
                  <div key={b.id} className="p-3 border rounded-lg flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-sm">
                    <div>
                      <p className="font-medium">
                        Queue #{b.queue_position ?? '-'} • {b.status}
                      </p>
                      <p className="text-xs text-slate-500">
                        {new Date(b.start_at).toLocaleString()} → {new Date(b.end_at).toLocaleString()} (₹{b.quoted_rate}/{b.billing_basis})
                      </p>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}

        {tab === 'operator' && (
          <div className="bg-white p-5 rounded-xl border shadow-sm space-y-3">
            <h2 className="font-semibold text-slate-800">Operator Job Execution</h2>
            {bookings.map((b) => (
              <div key={b.id} className="p-3 border rounded-lg flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-sm">
                <div>
                  <p className="font-medium">Booking {b.id.slice(0, 8)} • {b.status}</p>
                  <p className="text-xs text-slate-500">{new Date(b.start_at).toLocaleString()}</p>
                </div>
                <div className="flex gap-2">
                  {b.status === 'ASSIGNED' && (
                    <button onClick={() => handleStartJob(b.id)} className="px-3 py-1.5 bg-blue-600 text-white rounded-lg text-xs">
                      Start Job
                    </button>
                  )}
                  {b.status === 'IN_PROGRESS' && (
                    <button onClick={() => handleCompleteJob(b.id)} className="px-3 py-1.5 bg-emerald-600 text-white rounded-lg text-xs">
                      Complete & Confirm
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}

        {tab === 'billing' && (
          <div className="space-y-6">
            <div className="bg-white p-5 rounded-xl border shadow-sm space-y-3">
              <h2 className="font-semibold text-slate-800">Completed Jobs Ready for Invoicing</h2>
              {jobs.filter((j) => j.actual_end).map((j) => (
                <div key={j.id} className="p-3 border rounded-lg flex items-center justify-between text-sm">
                  <span>Job {j.id.slice(0, 8)} • Meter: {j.start_meter} → {j.end_meter} • Area: {j.measured_area_acres} ac</span>
                  <button onClick={() => handleGenerateInvoice(j.id)} className="px-3 py-1.5 bg-emerald-600 text-white rounded-lg text-xs">
                    Generate Invoice
                  </button>
                </div>
              ))}
            </div>

            <div className="bg-white p-5 rounded-xl border shadow-sm space-y-3">
              <h2 className="font-semibold text-slate-800">Invoices & Payments</h2>
              {invoices.map((inv) => {
                const balance = Number(inv.total_amount) - Number(inv.paid_amount);
                return (
                  <div key={inv.id} className="p-3 border rounded-lg flex items-center justify-between text-sm">
                    <div>
                      <p className="font-medium">{inv.invoice_number} • {inv.status}</p>
                      <p className="text-xs text-slate-500">Total: ₹{inv.total_amount} | Paid: ₹{inv.paid_amount} | Balance: ₹{balance.toFixed(2)}</p>
                    </div>
                    {balance > 0 && (
                      <button onClick={() => handlePayInvoice(inv.id, balance)} className="px-3 py-1.5 bg-amber-600 text-white rounded-lg text-xs">
                        Record Payment
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {tab === 'tools' && (
          <div className="bg-white p-5 rounded-xl border shadow-sm space-y-3">
            <h2 className="font-semibold text-slate-800">Fleet & Maintenance Status</h2>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {equipment.map((eq) => (
                <div key={eq.id} className="p-3 border rounded-lg flex items-center justify-between text-sm">
                  <div>
                    <p className="font-medium">{eq.asset_code} — {eq.name}</p>
                    <p className="text-xs text-slate-500">Status: {eq.status} • Hour Meter: {eq.hour_meter}h</p>
                  </div>
                  {eq.status === 'AVAILABLE' && (
                    <button onClick={() => handleReportBreakdown(eq.id)} className="px-3 py-1.5 bg-red-600 text-white rounded-lg text-xs">
                      Report Breakdown
                    </button>
                  )}
                </div>
              ))}
            </div>
          </div>
        )}
      </main>
    </div>
  );
}

export default App;
