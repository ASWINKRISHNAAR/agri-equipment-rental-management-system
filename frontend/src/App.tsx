import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  BarChart3,
  Bell,
  Calendar,
  CheckCircle2,
  CreditCard,
  Fuel,
  Hammer,
  IndianRupee,
  LogOut,
  PhoneCall,
  RefreshCw,
  Tractor,
  UserCheck,
  Users,
  Wrench,
} from 'lucide-react';
import { apiFetch, ApiError } from './services/api';
import { StatusBadge } from './components/StatusBadge';
import { BookingsPage } from './pages/Bookings';
import { EnquiriesPage } from './pages/Enquiries';
import { FarmerPortal } from './pages/FarmerPortal';
import { FarmersPage } from './pages/Farmers';
import { FuelLogsPage } from './pages/FuelLogs';
import { MaintenancePage } from './pages/Maintenance';
import { NotificationsPage } from './pages/Notifications';
import { OperatorsPage } from './pages/Operators';
import { RatesPage } from './pages/Rates';
import { ReportsPage } from './pages/Reports';
import { ToolRentalsPage } from './pages/ToolRentals';
import type {
  AuthUser,
  Booking,
  Enquiry,
  Equipment,
  EquipmentType,
  Farmer,
  Invoice,
  Job,
  MaintenanceRecord,
  Operator,
  OverviewReport,
  SparePart,
  Village,
} from './types';

type Tab = 'dashboard' | 'farmers' | 'enquiries' | 'bookings' | 'operators' | 'operator' | 'billing' | 'tools' | 'maintenance' | 'fuel' | 'rates' | 'alerts' | 'reports';

export function App() {
  const [user, setUser] = useState<AuthUser | null>(() => {
    const saved = localStorage.getItem('dharti_auth');
    return saved ? JSON.parse(saved) : null;
  });
  const [phone, setPhone] = useState('9826000001');
  const [password, setPassword] = useState('dharti123');
  const [loginError, setLoginError] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [pwChangeError, setPwChangeError] = useState('');
  const [isRegisterMode, setIsRegisterMode] = useState(false);
  const [regName, setRegName] = useState('');
  const [regVillageId, setRegVillageId] = useState('');
  const [publicVillages, setPublicVillages] = useState<Village[]>([]);

  const [tab, setTab] = useState<Tab>('dashboard');
  const [loading, setLoading] = useState(false);
  const [lastUpdated, setLastUpdated] = useState<string>('');
  const [banner, setBanner] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const [overview, setOverview] = useState<OverviewReport | null>(null);
  const [villages, setVillages] = useState<Village[]>([]);
  const [farmers, setFarmers] = useState<Farmer[]>([]);
  const [enquiries, setEnquiries] = useState<Enquiry[]>([]);
  const [eqTypes, setEqTypes] = useState<EquipmentType[]>([]);
  const [equipment, setEquipment] = useState<Equipment[]>([]);
  const [operators, setOperators] = useState<Operator[]>([]);
  const [bookings, setBookings] = useState<Booking[]>([]);
  const [jobs, setJobs] = useState<Job[]>([]);
  const [invoices, setInvoices] = useState<Invoice[]>([]);
  const [maintRecords, setMaintRecords] = useState<MaintenanceRecord[]>([]);
  const [spareParts, setSpareParts] = useState<SparePart[]>([]);

  const [farmerName, setFarmerName] = useState('');
  const [farmerPhone, setFarmerPhone] = useState('');
  const [farmerVillage, setFarmerVillage] = useState('');
  const [fieldLabel, setFieldLabel] = useState('Main Plot');
  const [fieldAcres, setFieldAcres] = useState('3.5');
  const [farmerSearch, setFarmerSearch] = useState('');

  const [bkFarmer, setBkFarmer] = useState('');
  const [bkField, setBkField] = useState('');
  const [bkType, setBkType] = useState('');
  const [bkEquip, setBkEquip] = useState('');
  const [bkOp, setBkOp] = useState('');
  const [bkStart, setBkStart] = useState(() => new Date(Date.now() + 3600000).toISOString().slice(0, 16));
  const [bkEnd, setBkEnd] = useState(() => new Date(Date.now() + 10800000).toISOString().slice(0, 16));

  const [payingInvId, setPayingInvId] = useState<string | null>(null);
  const [invPayAmount, setInvPayAmount] = useState('');
  const [invPayMethod, setInvPayMethod] = useState<'CASH' | 'UPI' | 'CREDIT'>('UPI');
  const [invPayRef, setInvPayRef] = useState('');
  const [invPayIdemKey, setInvPayIdemKey] = useState('');

  const token = user?.access_token;
  const notify = (type: 'success' | 'error', text: string) => setBanner({ type, text });

  async function loadAll() {
    if (!token) return;
    setLoading(true);
    try {
      const [ov, vil, frm, enq, eqt, eq, ops, bks, jbs, invs, mnt, prt] = await Promise.all([
        apiFetch<OverviewReport>('/reports/overview', {}, token),
        apiFetch<Village[]>('/villages', {}, token),
        apiFetch<Farmer[]>('/farmers', {}, token),
        apiFetch<Enquiry[]>('/enquiries', {}, token),
        apiFetch<EquipmentType[]>('/equipment-types', {}, token),
        apiFetch<Equipment[]>('/equipment', {}, token),
        apiFetch<Operator[]>('/operators', {}, token),
        apiFetch<Booking[]>('/bookings', {}, token),
        apiFetch<Job[]>('/jobs', {}, token),
        apiFetch<Invoice[]>('/invoices', {}, token),
        apiFetch<MaintenanceRecord[]>('/maintenance', {}, token),
        apiFetch<SparePart[]>('/spare-parts', {}, token),
      ]);
      setOverview(ov);
      setVillages(vil);
      setFarmers(frm);
      setEnquiries(enq);
      setEqTypes(eqt);
      setEquipment(eq);
      setOperators(ops);
      setBookings(bks);
      setJobs(jbs);
      setInvoices(invs);
      setMaintRecords(mnt);
      setSpareParts(prt);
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
      notify('error', err.message || 'Failed to load data');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    if (token && !user?.must_change_password && user?.role !== 'farmer') {
      loadAll();
      const timer = setInterval(loadAll, 20000);
      return () => clearInterval(timer);
    }
  }, [token, user?.must_change_password, user?.role]);

  useEffect(() => {
    if (!user && isRegisterMode && publicVillages.length === 0) {
      apiFetch<Village[]>('/farmer-portal/villages')
        .then((v) => {
          setPublicVillages(v);
          if (v.length) setRegVillageId(v[0].id);
        })
        .catch(() => {});
    }
  }, [user, isRegisterMode]);

  async function handleFarmerRegister(e: React.FormEvent) {
    e.preventDefault();
    setLoginError('');
    try {
      const data = await apiFetch<AuthUser>('/farmer-portal/register', {
        method: 'POST',
        body: JSON.stringify({
          name: regName,
          phone,
          password,
          village_id: regVillageId || publicVillages[0]?.id,
          preferred_language: 'hi',
        }),
      });
      localStorage.setItem('dharti_auth', JSON.stringify(data));
      setUser(data);
    } catch (err: any) {
      setLoginError(err.message || 'Registration failed');
    }
  }

  async function handleChangePassword(e: React.FormEvent) {
    e.preventDefault();
    setPwChangeError('');
    try {
      await apiFetch(
        '/auth/change-password',
        { method: 'POST', body: JSON.stringify({ current_password: password, new_password: newPassword }) },
        token
      );
      if (user) {
        const updated = { ...user, must_change_password: false };
        localStorage.setItem('dharti_auth', JSON.stringify(updated));
        setUser(updated);
      }
      setNewPassword('');
      setPassword('');
    } catch (err: any) {
      setPwChangeError(err.message || 'Password change failed');
    }
  }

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
          body: JSON.stringify({ name: farmerName, phone: farmerPhone, village_id: farmerVillage, preferred_language: 'hi' }),
        },
        token
      );
      await apiFetch(
        `/farmers/${created.id}/fields`,
        { method: 'POST', body: JSON.stringify({ label: fieldLabel, area_acres: Number(fieldAcres), original_unit: 'acre' }) },
        token
      );
      setFarmerName('');
      setFarmerPhone('');
      notify('success', `Farmer ${created.name} & field (${fieldAcres} acres) saved.`);
      loadAll();
    } catch (err: any) {
      notify('error', err.message);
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
      notify('success', `Booking confirmed! Queue #${bk.queue_position ?? 1} (${bk.status}).`);
      loadAll();
    } catch (err: any) {
      if (err instanceof ApiError && err.status === 409) {
        const nextAt = err.details?.next_available_at
          ? ` Next available: ${new Date(String(err.details.next_available_at)).toLocaleString()}`
          : '';
        notify('error', `Conflict (${err.code}): ${err.message}${nextAt}`);
      } else {
        notify('error', err.message);
      }
    }
  }

  async function handleReschedule(bookingId: string) {
    const newStart = new Date(Date.now() + 86400000);
    const newEnd = new Date(newStart.getTime() + 2 * 3600000);
    try {
      await apiFetch(
        `/bookings/${bookingId}/reschedule`,
        {
          method: 'POST',
          body: JSON.stringify({ start_at: newStart.toISOString(), end_at: newEnd.toISOString(), reason: 'Weather reschedule' }),
        },
        token
      );
      notify('success', 'Booking rescheduled safely (no conflicts).');
      loadAll();
    } catch (err: any) {
      notify('error', err.message);
    }
  }

  async function handleStartJob(bookingId: string) {
    const meter = window.prompt('Enter start hour meter reading:', '1200');
    if (!meter) return;
    try {
      await apiFetch(`/jobs/${bookingId}/start`, { method: 'POST', body: JSON.stringify({ start_meter: Number(meter) }) }, token);
      notify('success', 'Job started.');
      loadAll();
    } catch (err: any) {
      notify('error', err.message);
    }
  }

  async function handleCompleteJob(bookingId: string) {
    const endMeter = window.prompt('Enter end hour meter reading:', '1203.5');
    const acres = window.prompt('Enter measured area (acres):', '3.5');
    if (!endMeter || !acres) return;
    const waitingStr = window.prompt('Non-billable waiting/stuck time (minutes, e.g. black soil):', '0');
    const waitingMins = Number(waitingStr || '0');
    try {
      await apiFetch(
        `/jobs/${bookingId}/complete`,
        {
          method: 'POST',
          body: JSON.stringify({
            end_meter: Number(endMeter),
            measured_area_acres: Number(acres),
            waiting_minutes: isNaN(waitingMins) || waitingMins < 0 ? 0 : waitingMins,
          }),
        },
        token
      );
      notify('success', 'Job completed. Awaiting independent owner/farmer confirmation.');
      loadAll();
    } catch (err: any) {
      notify('error', err.message);
    }
  }

  async function handleConfirmJob(bookingId: string) {
    const note = window.prompt('Farmer confirmation note:', 'Verified with farmer on field');
    if (!note) return;
    try {
      await apiFetch(`/jobs/${bookingId}/confirmation`, { method: 'POST', body: JSON.stringify({ note }) }, token);
      notify('success', 'Farmer confirmation recorded.');
      loadAll();
    } catch (err: any) {
      notify('error', err.message);
    }
  }

  async function handleUploadEvidence(bookingId: string, file: File) {
    const apiBase = import.meta.env.VITE_API_BASE_URL || 'http://localhost:8000/api/v1';
    const form = new FormData();
    form.append('file', file);
    try {
      const res = await fetch(`${apiBase}/jobs/${bookingId}/evidence`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
        body: form,
      });
      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        throw new Error(body?.detail?.error?.message || 'Photo upload failed');
      }
      notify('success', `Photo evidence "${file.name}" uploaded.`);
    } catch (err: any) {
      notify('error', err.message);
    }
  }

  async function handleDisputeJob(bookingId: string) {
    const area = window.prompt('Farmer claimed area (acres):', '4.0');
    const reason = window.prompt('Dispute reason:', 'Black soil boundary measurement difference');
    if (!area || !reason) return;
    try {
      await apiFetch(
        `/jobs/${bookingId}/dispute`,
        { method: 'POST', body: JSON.stringify({ disputed_area_acres: Number(area), reason }) },
        token
      );
      notify('success', 'Dispute logged while preserving operator measurement.');
      loadAll();
    } catch (err: any) {
      notify('error', err.message);
    }
  }

  async function handleGenerateInvoice(jobId: string) {
    try {
      const inv = await apiFetch<Invoice>(`/invoices/from-job/${jobId}`, { method: 'POST' }, token);
      notify('success', `Invoice ${inv.invoice_number} generated for ₹${inv.total_amount}.`);
      loadAll();
    } catch (err: any) {
      notify('error', err.message);
    }
  }

  async function handlePrintReceipt(invoiceId: string) {
    // Open window synchronously during click gesture so browser popup blocker does not block it
    const win = window.open('', '_blank');
    if (!win) {
      notify('error', 'Popup blocked. Please allow popups for localhost:5173.');
      return;
    }
    win.document.write('<p style="font-family:sans-serif;padding:24px;">Loading invoice receipt...</p>');
    try {
      const apiBase = import.meta.env.VITE_API_BASE_URL || 'http://localhost:8000/api/v1';
      const res = await fetch(`${apiBase}/invoices/${invoiceId}/receipt`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!res.ok) {
        const errText = await res.text();
        throw new Error(`Failed to load receipt (${res.status}): ${errText}`);
      }
      const html = await res.text();
      win.document.open();
      win.document.write(html);
      win.document.close();
      win.focus();
      setTimeout(() => win.print(), 300);
    } catch (err: any) {
      win.close();
      notify('error', err.message || 'Could not generate printable PDF receipt.');
    }
  }

  function openPaymentForm(inv: Invoice) {
    const balance = Math.max(0, Number(inv.total_amount) - Number(inv.paid_amount));
    setPayingInvId(inv.id);
    setInvPayAmount(balance.toFixed(2));
    setInvPayMethod('UPI');
    setInvPayRef('');
    setInvPayIdemKey(`invpay-${inv.id}-${crypto.randomUUID()}`);
  }

  async function submitInvoicePayment(e: React.FormEvent, invoiceId: string) {
    e.preventDefault();
    const amt = Number(invPayAmount);
    if (!amt || amt <= 0) {
      notify('error', 'Enter a valid positive payment amount.');
      return;
    }
    try {
      await apiFetch(
        `/invoices/${invoiceId}/payments`,
        {
          method: 'POST',
          body: JSON.stringify({
            amount: amt,
            method: invPayMethod,
            reference: invPayRef || null,
            idempotency_key: invPayIdemKey || `invpay-${invoiceId}-${crypto.randomUUID()}`,
          }),
        },
        token
      );
      notify('success', `Payment of ₹${amt} (${invPayMethod}) recorded.`);
      setPayingInvId(null);
      setInvPayRef('');
      loadAll();
    } catch (err: any) {
      notify('error', err.message);
    }
  }

  if (!user) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-emerald-950 p-4">
        <div className="w-full max-w-md bg-white rounded-2xl shadow-xl p-8">
          <div className="flex items-center gap-3 mb-6">
            <div className="p-3 bg-emerald-100 text-emerald-700 rounded-xl"><Tractor className="w-7 h-7" /></div>
            <div>
              <h1 className="text-xl font-bold text-slate-900">Dharti Agri Rentals</h1>
              <p className="text-sm text-slate-500">Indore Farm Equipment Operations</p>
            </div>
          </div>
          {loginError && <div className="mb-4 p-3 rounded-lg bg-red-50 text-red-700 text-sm border border-red-200">{loginError}</div>}
          <form onSubmit={isRegisterMode ? handleFarmerRegister : handleLogin} className="space-y-4">
            {isRegisterMode && (
              <>
                <div>
                  <label className="block text-sm font-medium text-slate-700 mb-1">Full Name</label>
                  <input type="text" value={regName} onChange={(e) => setRegName(e.target.value)} className="w-full px-3 py-2 border rounded-lg" required />
                </div>
                <div>
                  <label className="block text-sm font-medium text-slate-700 mb-1">Village</label>
                  <select value={regVillageId} onChange={(e) => setRegVillageId(e.target.value)} className="w-full px-3 py-2 border rounded-lg" required>
                    {publicVillages.map((v) => <option key={v.id} value={v.id}>{v.name} ({v.district})</option>)}
                  </select>
                </div>
              </>
            )}
            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1">Phone</label>
              <input type="text" value={phone} onChange={(e) => setPhone(e.target.value)} className="w-full px-3 py-2 border rounded-lg" required />
            </div>
            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1">Password</label>
              <input type="password" value={password} onChange={(e) => setPassword(e.target.value)} className="w-full px-3 py-2 border rounded-lg" required />
            </div>
            <button type="submit" className="w-full py-2.5 bg-emerald-600 hover:bg-emerald-700 text-white font-semibold rounded-lg">
              {isRegisterMode ? 'Create Farmer Account' : 'Sign In'}
            </button>
          </form>
          <div className="mt-4 text-center">
            <button
              type="button"
              onClick={() => {
                setIsRegisterMode(!isRegisterMode);
                setLoginError('');
              }}
              className="text-xs font-medium text-emerald-700 hover:underline"
            >
              {isRegisterMode ? 'Already have an account? Sign in' : 'New Farmer? Register for Farmer Portal'}
            </button>
          </div>
          <div className="mt-6 pt-4 border-t text-xs text-slate-500 space-y-1">
            <p className="font-semibold text-slate-700">Demo Accounts (password: dharti123):</p>
            <div className="flex gap-2 flex-wrap">
              <button type="button" onClick={() => setPhone('9826000001')} className="px-2 py-1 bg-slate-100 rounded">Owner/Manager</button>
              <button type="button" onClick={() => setPhone('9826000002')} className="px-2 py-1 bg-slate-100 rounded">Operator</button>
              <button type="button" onClick={() => setPhone('9826000003')} className="px-2 py-1 bg-slate-100 rounded">Finance</button>
            </div>
          </div>
        </div>
      </div>
    );
  }

  if (user.must_change_password) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-emerald-950 p-4">
        <div className="w-full max-w-md bg-white rounded-2xl shadow-xl p-8 space-y-4">
          <h1 className="text-xl font-bold text-slate-900">Change Temporary Password</h1>
          <p className="text-sm text-slate-600">
            For security, you must set a new password (at least 8 characters) before accessing Dharti Agri Rentals.
          </p>
          {pwChangeError && (
            <div className="p-3 rounded-lg bg-red-50 text-red-700 text-sm border border-red-200">{pwChangeError}</div>
          )}
          <form onSubmit={handleChangePassword} className="space-y-3">
            <input
              type="password"
              placeholder="Current / Temporary Password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="w-full px-3 py-2 border rounded-lg text-sm"
              required
            />
            <input
              type="password"
              placeholder="New Password (min 8 characters)"
              minLength={8}
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              className="w-full px-3 py-2 border rounded-lg text-sm"
              required
            />
            <button type="submit" className="w-full py-2.5 bg-emerald-600 hover:bg-emerald-700 text-white font-semibold rounded-lg text-sm">
              Update Password &amp; Continue
            </button>
          </form>
          <button onClick={handleLogout} className="w-full text-xs text-slate-500 underline">Sign out</button>
        </div>
      </div>
    );
  }

  if (user.role === 'farmer') {
    return <FarmerPortal user={user} onLogout={handleLogout} />;
  }

  const filteredFarmers = farmers.filter(
    (f) => f.name.toLowerCase().includes(farmerSearch.toLowerCase()) || f.phone.includes(farmerSearch)
  );

  return (
    <div className="min-h-screen flex flex-col">
      <header className="bg-emerald-900 text-white px-6 py-3 flex items-center justify-between shadow">
        <div className="flex items-center gap-3">
          <Tractor className="w-6 h-6 text-emerald-300" />
          <span className="font-bold text-lg">Dharti Agri Rentals</span>
          <span className="text-xs bg-emerald-800 px-2 py-0.5 rounded-full uppercase">{user.role}</span>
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

      <nav className="bg-white border-b px-6 flex gap-1 overflow-x-auto">
        {(
          [
            ['dashboard', 'Dashboard', Tractor, ['owner', 'manager', 'finance']],
            ['farmers', 'Farmers', Users, ['owner', 'manager']],
            ['enquiries', 'Enquiries', PhoneCall, ['owner', 'manager']],
            ['bookings', 'Bookings', Calendar, ['owner', 'manager']],
            ['operators', 'Operators', UserCheck, ['owner', 'manager', 'finance']],
            ['operator', 'Job Monitor', CheckCircle2, ['owner', 'manager', 'operator']],
            ['billing', 'Billing', CreditCard, ['owner', 'manager', 'finance']],
            ['tools', 'Small Tools', Hammer, ['owner', 'manager']],
            ['maintenance', 'Maintenance', Wrench, ['owner', 'manager', 'operator']],
            ['fuel', 'Fuel & Expenses', Fuel, ['owner', 'manager', 'operator', 'finance']],
            ['rates', 'Rates & Fleet', IndianRupee, ['owner', 'manager', 'finance']],
            ['alerts', 'Hindi Alerts', Bell, ['owner', 'manager', 'operator']],
            ['reports', 'Reports', BarChart3, ['owner', 'manager', 'finance']],
          ] as const
        )
          .filter(([, , , roles]) => (roles as readonly string[]).includes(user.role))
          .map(([id, label, Icon]) => (
          <button
            key={id}
            onClick={() => setTab(id)}
            className={`flex items-center gap-1.5 px-3.5 py-3 text-sm font-medium border-b-2 whitespace-nowrap ${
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
          <div className={`p-4 rounded-xl border flex items-center justify-between ${banner.type === 'success' ? 'bg-emerald-50 border-emerald-200 text-emerald-800' : 'bg-red-50 border-red-200 text-red-800'}`}>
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
                <p className="text-2xl font-bold text-slate-900 mt-1">{overview.available_equipment} / {overview.total_equipment}</p>
                <p className="text-xs text-slate-500 mt-1">Active Bookings: {overview.active_bookings}</p>
              </div>
              <div className="bg-white p-5 rounded-xl border shadow-sm">
                <p className="text-xs text-slate-500 uppercase font-semibold">Pending Enquiries</p>
                <p className="text-2xl font-bold text-slate-900 mt-1">{overview.pending_enquiries}</p>
                <p className="text-xs text-red-600 mt-1">Service Due: {overview.maintenance_due_count}</p>
              </div>
            </div>
          </div>
        )}

        {tab === 'farmers' && token && (
          <FarmersPage token={token} farmers={farmers} villages={villages} onRefresh={loadAll} notify={notify} />
        )}

        {tab === 'enquiries' && token && (
          <EnquiriesPage token={token} enquiries={enquiries} farmers={farmers} eqTypes={eqTypes} onRefresh={loadAll} notify={notify} />
        )}

        {tab === 'bookings' && token && (
          <BookingsPage token={token} bookings={bookings} farmers={farmers} eqTypes={eqTypes} equipment={equipment} operators={operators} onRefresh={loadAll} notify={notify} />
        )}

        {tab === 'operator' && (
          <div className="bg-white p-5 rounded-xl border shadow-sm space-y-3">
            <h2 className="font-semibold text-slate-800">Operator Job Execution, Evidence &amp; Disputes</h2>
            {bookings.map((b) => {
              const job = jobs.find((j) => j.booking_id === b.id);
              return (
                <div key={b.id} className="p-3 border rounded-lg flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-sm">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-medium">Booking {b.id.slice(0, 8)}</span>
                      <StatusBadge status={b.status} />
                      {job?.farmer_confirmed_at && (
                        <span className="text-xs px-2 py-0.5 rounded bg-emerald-100 text-emerald-800">Farmer Confirmed</span>
                      )}
                      {job && job.waiting_minutes ? (
                        <span className="text-xs px-2 py-0.5 rounded bg-amber-100 text-amber-800">Waiting: {job.waiting_minutes}m</span>
                      ) : null}
                    </div>
                    <p className="text-xs text-slate-500">{new Date(b.start_at).toLocaleString()}</p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    {b.status === 'ASSIGNED' && (
                      <button onClick={() => handleStartJob(b.id)} className="px-3 py-1.5 bg-blue-600 text-white rounded-lg text-xs">Start Job</button>
                    )}
                    {b.status === 'IN_PROGRESS' && (
                      <button onClick={() => handleCompleteJob(b.id)} className="px-3 py-1.5 bg-emerald-600 text-white rounded-lg text-xs">Complete Job</button>
                    )}
                    {job && (
                      <label className="px-3 py-1.5 bg-slate-100 hover:bg-slate-200 text-slate-800 rounded-lg text-xs cursor-pointer">
                        Upload Photo
                        <input
                          type="file"
                          accept="image/jpeg,image/png,image/webp"
                          capture="environment"
                          className="hidden"
                          onChange={(e) => {
                            const f = e.target.files?.[0];
                            if (f) handleUploadEvidence(b.id, f);
                          }}
                        />
                      </label>
                    )}
                    {b.status === 'COMPLETED' && !job?.farmer_confirmed_at && ['owner', 'manager'].includes(user.role) && (
                      <button onClick={() => handleConfirmJob(b.id)} className="px-3 py-1.5 bg-indigo-600 text-white rounded-lg text-xs">Confirm Work</button>
                    )}
                    {b.status === 'COMPLETED' && (
                      <button onClick={() => handleDisputeJob(b.id)} className="px-3 py-1.5 bg-amber-600 text-white rounded-lg text-xs">Log Dispute</button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {tab === 'billing' && (
          <div className="space-y-6">
            <div className="bg-white p-5 rounded-xl border shadow-sm space-y-3">
              <h2 className="font-semibold text-slate-800">Completed Jobs Ready for Invoicing</h2>
              {jobs.filter((j) => j.actual_end).map((j) => (
                <div key={j.id} className="p-3 border rounded-lg flex items-center justify-between text-sm">
                  <div>
                    <span>Job {j.id.slice(0, 8)} • Meter: {j.start_meter} → {j.end_meter} • Area: {j.measured_area_acres} ac</span>
                    {j.dispute_status && <span className="ml-2 text-xs text-red-600 font-semibold">(Disputed: {j.disputed_area_acres} ac — {j.dispute_reason})</span>}
                  </div>
                  <button onClick={() => handleGenerateInvoice(j.id)} className="px-3 py-1.5 bg-emerald-600 text-white rounded-lg text-xs">Generate Invoice</button>
                </div>
              ))}
            </div>
            <div className="bg-white p-5 rounded-xl border shadow-sm space-y-3">
              <h2 className="font-semibold text-slate-800">Invoices & Payments</h2>
              {invoices.map((inv) => {
                const balance = Number(inv.total_amount) - Number(inv.paid_amount);
                return (
                  <div key={inv.id} className="p-3 border rounded-lg text-sm">
                    <div className="flex items-center justify-between gap-2">
                    <div>
                      <div className="flex items-center gap-2"><span className="font-medium">{inv.invoice_number}</span><StatusBadge status={inv.status} /></div>
                      <p className="text-xs text-slate-500">Total: ₹{inv.total_amount} | Paid: ₹{inv.paid_amount} | Balance: ₹{balance.toFixed(2)}</p>
                    </div>
                    <div className="flex gap-2">
                      <button onClick={() => handlePrintReceipt(inv.id)} className="px-3 py-1.5 bg-slate-800 hover:bg-slate-700 text-white rounded-lg text-xs">View / Print PDF</button>
                      {balance > 0 && (
                        <button onClick={() => openPaymentForm(inv)} className="px-3 py-1.5 bg-amber-600 text-white rounded-lg text-xs">Record Payment</button>
                      )}
                    </div>
                  </div>
                  {payingInvId === inv.id && (
                    <form onSubmit={(e) => submitInvoicePayment(e, inv.id)} className="mt-2 p-3 bg-slate-50 border rounded-lg flex flex-wrap items-end gap-2 text-xs">
                      <div>
                        <label className="block text-slate-600 mb-1">Amount (Max ₹{balance.toFixed(2)})</label>
                        <input
                          type="number"
                          step="0.01"
                          min="0.01"
                          value={invPayAmount}
                          onChange={(e) => setInvPayAmount(e.target.value)}
                          className="px-2.5 py-1.5 border rounded bg-white w-32"
                          required
                        />
                      </div>
                      <div>
                        <label className="block text-slate-600 mb-1">Method</label>
                        <select
                          value={invPayMethod}
                          onChange={(e) => setInvPayMethod(e.target.value as 'CASH' | 'UPI' | 'CREDIT')}
                          className="px-2.5 py-1.5 border rounded bg-white"
                        >
                          <option value="CASH">CASH</option>
                          <option value="UPI">UPI</option>
                          <option value="CREDIT">CREDIT</option>
                        </select>
                      </div>
                      <div>
                        <label className="block text-slate-600 mb-1">Reference (optional)</label>
                        <input
                          placeholder="UPI UTR / Receipt #"
                          value={invPayRef}
                          onChange={(e) => setInvPayRef(e.target.value)}
                          className="px-2.5 py-1.5 border rounded bg-white w-40"
                        />
                      </div>
                      <button type="submit" className="px-3 py-1.5 bg-emerald-600 text-white rounded font-medium">Confirm Payment</button>
                      <button type="button" onClick={() => setPayingInvId(null)} className="px-2 py-1.5 text-slate-500 underline">Cancel</button>
                    </form>
                  )}
                </div>
                );
              })}
            </div>
          </div>
        )}

        {tab === 'operators' && token && (
          <OperatorsPage token={token} operators={operators} equipment={equipment} eqTypes={eqTypes} overview={overview} onRefresh={loadAll} notify={notify} />
        )}

        {tab === 'tools' && token && (
          <ToolRentalsPage token={token} equipment={equipment} farmers={farmers} onRefresh={loadAll} notify={notify} />
        )}

        {tab === 'fuel' && token && (
          <FuelLogsPage token={token} equipment={equipment} onRefresh={loadAll} notify={notify} />
        )}

        {tab === 'maintenance' && token && (
          <MaintenancePage token={token} equipment={equipment} records={maintRecords} parts={spareParts} onRefresh={loadAll} notify={notify} />
        )}

        {tab === 'rates' && token && (
          <RatesPage token={token} eqTypes={eqTypes} equipment={equipment} onRefresh={loadAll} notify={notify} />
        )}

        {tab === 'alerts' && token && (
          <NotificationsPage token={token} notify={notify} />
        )}

        {tab === 'reports' && <ReportsPage overview={overview} token={token} />}
      </main>
    </div>
  );
}

export default App;
