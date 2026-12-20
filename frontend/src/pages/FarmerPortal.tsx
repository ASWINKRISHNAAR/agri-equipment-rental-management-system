import React, { useEffect, useState } from 'react';
import { Bell, Calendar, CreditCard, LogOut, MessageSquareWarning, RefreshCw, Tractor } from 'lucide-react';
import { apiFetch } from '../services/api';
import { StatusBadge } from '../components/StatusBadge';
import type { AuthUser } from '../types';

type FTab = 'dashboard' | 'book' | 'bookings' | 'invoices' | 'complaints';

interface Props {
  user: AuthUser;
  onLogout: () => void;
}

export function FarmerPortal({ user, onLogout }: Props) {
  const [tab, setTab] = useState<FTab>('dashboard');
  const [data, setData] = useState<any>(null);
  const [banner, setBanner] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const [fieldLabel, setFieldLabel] = useState('');
  const [fieldAcres, setFieldAcres] = useState('2.5');
  const [fieldCrop, setFieldCrop] = useState('Wheat');

  const [bkField, setBkField] = useState('');
  const [bkType, setBkType] = useState('');
  const [bkStart, setBkStart] = useState(() => new Date(Date.now() + 86400000).toISOString().slice(0, 16));
  const [bkEnd, setBkEnd] = useState(() => new Date(Date.now() + 93600000).toISOString().slice(0, 16));
  const [bkAdvance, setBkAdvance] = useState('500');

  const [compCat, setCompCat] = useState('DELAY');
  const [compDesc, setCompDesc] = useState('');

  const token = user.access_token;
  const notify = (type: 'success' | 'error', text: string) => setBanner({ type, text });

  async function load() {
    try {
      const res = await apiFetch<any>('/farmer-portal/dashboard', {}, token);
      setData(res);
      if (res.farmer?.fields?.length && !bkField) setBkField(res.farmer.fields[0].id);
      if (res.equipment_types?.length && !bkType) setBkType(res.equipment_types[0].id);
    } catch (err: any) {
      notify('error', err.message || 'Failed to load farmer dashboard');
    }
  }

  useEffect(() => {
    load();
  }, [token]);

  async function handleAddField(e: React.FormEvent) {
    e.preventDefault();
    try {
      await apiFetch(
        '/farmer-portal/fields',
        { method: 'POST', body: JSON.stringify({ label: fieldLabel, area_acres: Number(fieldAcres), crop: fieldCrop }) },
        token
      );
      setFieldLabel('');
      notify('success', 'Field added in acres.');
      load();
    } catch (err: any) {
      notify('error', err.message);
    }
  }

  async function handleBook(e: React.FormEvent) {
    e.preventDefault();
    try {
      await apiFetch(
        '/farmer-portal/bookings',
        {
          method: 'POST',
          body: JSON.stringify({
            field_id: bkField || data?.farmer?.fields?.[0]?.id,
            equipment_type_id: bkType || data?.equipment_types?.[0]?.id,
            start_at: new Date(bkStart).toISOString(),
            end_at: new Date(bkEnd).toISOString(),
            advance_amount: Number(bkAdvance || '0'),
            advance_method: Number(bkAdvance || '0') > 0 ? 'UPI' : null,
          }),
        },
        token
      );
      notify('success', 'Booking request submitted! Track queue position in My Bookings.');
      setTab('bookings');
      load();
    } catch (err: any) {
      notify('error', err.message);
    }
  }

  async function handleCancel(id: string) {
    if (!window.confirm('Cancel this booking? Any collected advance will be queued for refund.')) return;
    try {
      await apiFetch(`/farmer-portal/bookings/${id}/cancel`, { method: 'POST' }, token);
      notify('success', 'Booking cancelled.');
      load();
    } catch (err: any) {
      notify('error', err.message);
    }
  }

  async function handleConfirm(id: string) {
    try {
      await apiFetch(`/farmer-portal/jobs/${id}/confirm`, { method: 'POST' }, token);
      notify('success', 'Thank you! Work confirmation recorded.');
      load();
    } catch (err: any) {
      notify('error', err.message);
    }
  }

  async function handleRate(id: string) {
    const rating = Number(window.prompt('Rate this service (1 to 5):', '5'));
    if (!rating || rating < 1 || rating > 5) return;
    const comment = window.prompt('Short review comment (optional):', 'Good timely work') || '';
    try {
      await apiFetch(`/farmer-portal/bookings/${id}/feedback`, { method: 'POST', body: JSON.stringify({ rating, comment }) }, token);
      notify('success', `Thank you for rating ${rating}/5!`);
      load();
    } catch (err: any) {
      notify('error', err.message);
    }
  }

  async function handleComplaint(e: React.FormEvent) {
    e.preventDefault();
    try {
      await apiFetch('/farmer-portal/complaints', { method: 'POST', body: JSON.stringify({ category: compCat, description: compDesc }) }, token);
      setCompDesc('');
      notify('success', 'Complaint submitted. Our team will respond shortly.');
      load();
    } catch (err: any) {
      notify('error', err.message);
    }
  }

  async function handlePrintReceipt(invoiceId: string) {
    const win = window.open('', '_blank');
    if (!win) return;
    const apiBase = import.meta.env.VITE_API_BASE_URL || 'http://localhost:8000/api/v1';
    const res = await fetch(`${apiBase}/invoices/${invoiceId}/receipt`, { headers: { Authorization: `Bearer ${token}` } });
    if (!res.ok) {
      win.close();
      notify('error', 'Could not load invoice PDF receipt.');
      return;
    }
    const html = await res.text();
    win.document.open();
    win.document.write(html);
    win.document.close();
    win.focus();
  }

  return (
    <div className="min-h-screen flex flex-col bg-slate-50">
      <header className="bg-emerald-800 text-white px-6 py-3 flex items-center justify-between shadow">
        <div className="flex items-center gap-3">
          <Tractor className="w-6 h-6 text-emerald-200" />
          <span className="font-bold text-lg">Dharti Kisan Portal</span>
          <span className="text-xs bg-emerald-700 px-2 py-0.5 rounded-full">Farmer</span>
        </div>
        <div className="flex items-center gap-3 text-sm">
          <button onClick={load} className="p-1.5 hover:bg-emerald-700 rounded"><RefreshCw className="w-4 h-4" /></button>
          <span>{user.user_name}</span>
          <button onClick={onLogout} className="flex items-center gap-1 bg-emerald-700 hover:bg-emerald-600 px-3 py-1.5 rounded-lg">
            <LogOut className="w-4 h-4" /> Logout
          </button>
        </div>
      </header>

      <nav className="bg-white border-b px-6 flex gap-1 overflow-x-auto">
        {([
          ['dashboard', 'My Dashboard', Bell],
          ['book', 'Book Equipment', Tractor],
          ['bookings', 'My Bookings', Calendar],
          ['invoices', 'Invoices & Refunds', CreditCard],
          ['complaints', 'Complaints', MessageSquareWarning],
        ] as const).map(([id, label, Icon]) => (
          <button
            key={id}
            onClick={() => setTab(id)}
            className={`flex items-center gap-1.5 px-4 py-3 text-sm font-medium border-b-2 whitespace-nowrap ${
              tab === id ? 'border-emerald-600 text-emerald-700' : 'border-transparent text-slate-600'
            }`}
          >
            <Icon className="w-4 h-4" /> {label}
          </button>
        ))}
      </nav>

      <main className="flex-1 max-w-6xl w-full mx-auto p-6 space-y-6">
        {banner && (
          <div className={`p-3 rounded-lg border text-sm flex justify-between ${banner.type === 'success' ? 'bg-emerald-50 border-emerald-200 text-emerald-800' : 'bg-red-50 border-red-200 text-red-800'}`}>
            <span>{banner.text}</span>
            <button onClick={() => setBanner(null)} className="text-xs underline">Dismiss</button>
          </div>
        )}

        {!data ? (
          <p className="text-sm text-slate-500">Loading your portal...</p>
        ) : (
          <>
            {tab === 'dashboard' && (
              <div className="space-y-6">
                <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
                  <div className="bg-white p-4 rounded-xl border shadow-sm"><p className="text-xs text-slate-500">Total Bookings</p><p className="text-2xl font-bold">{data.summary.total_bookings}</p></div>
                  <div className="bg-white p-4 rounded-xl border shadow-sm"><p className="text-xs text-slate-500">Pending Dues</p><p className="text-2xl font-bold text-amber-600">₹{data.summary.pending_dues}</p></div>
                  <div className="bg-white p-4 rounded-xl border shadow-sm"><p className="text-xs text-slate-500">Pending Refunds</p><p className="text-2xl font-bold text-emerald-700">₹{data.summary.pending_refunds}</p></div>
                  <div className="bg-white p-4 rounded-xl border shadow-sm"><p className="text-xs text-slate-500">Open Complaints</p><p className="text-2xl font-bold text-red-600">{data.summary.open_complaints}</p></div>
                </div>
                <div className="bg-white p-5 rounded-xl border shadow-sm space-y-2">
                  <h2 className="font-semibold text-slate-800">Notifications (हिंदी / English)</h2>
                  {data.notifications.length === 0 ? (
                    <p className="text-sm text-slate-500">No notifications yet.</p>
                  ) : (
                    data.notifications.map((n: any) => (
                      <div key={n.id} className="p-3 bg-emerald-50 border border-emerald-100 rounded-lg text-sm">
                        <p className="font-medium text-emerald-950">{n.message_hi}</p>
                        <p className="text-xs text-slate-600 mt-0.5">{n.message_en}</p>
                      </div>
                    ))
                  )}
                </div>
              </div>
            )}

            {tab === 'book' && (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                <form onSubmit={handleAddField} className="bg-white p-5 rounded-xl border shadow-sm space-y-3 h-fit">
                  <h2 className="font-semibold text-slate-800">My Fields ({data.farmer.fields.length})</h2>
                  {data.farmer.fields.map((fl: any) => (
                    <div key={fl.id} className="p-2.5 border rounded text-sm flex justify-between">
                      <span>{fl.label} {fl.crop ? `(${fl.crop})` : ''}</span>
                      <span className="font-semibold">{fl.area_acres} ac</span>
                    </div>
                  ))}
                  <input placeholder="New Field Name" value={fieldLabel} onChange={(e) => setFieldLabel(e.target.value)} className="w-full px-3 py-2 border rounded text-sm" required />
                  <div className="grid grid-cols-2 gap-2">
                    <input type="number" step="0.1" placeholder="Area (acres)" value={fieldAcres} onChange={(e) => setFieldAcres(e.target.value)} className="px-3 py-2 border rounded text-sm" required />
                    <input placeholder="Crop" value={fieldCrop} onChange={(e) => setFieldCrop(e.target.value)} className="px-3 py-2 border rounded text-sm" />
                  </div>
                  <button type="submit" className="w-full py-2 bg-slate-800 text-white rounded-lg text-sm">Add Field</button>
                </form>

                <form onSubmit={handleBook} className="bg-white p-5 rounded-xl border shadow-sm space-y-3 h-fit">
                  <h2 className="font-semibold text-slate-800">Request Equipment Booking</h2>
                  <select value={bkField} onChange={(e) => setBkField(e.target.value)} className="w-full px-3 py-2 border rounded text-sm" required>
                    {data.farmer.fields.map((fl: any) => <option key={fl.id} value={fl.id}>{fl.label} ({fl.area_acres} ac)</option>)}
                  </select>
                  <select value={bkType} onChange={(e) => setBkType(e.target.value)} className="w-full px-3 py-2 border rounded text-sm" required>
                    {data.equipment_types.map((t: any) => <option key={t.id} value={t.id}>{t.name} — ₹{t.default_rate}/{t.billing_basis}</option>)}
                  </select>
                  <input type="datetime-local" value={bkStart} onChange={(e) => setBkStart(e.target.value)} className="w-full px-3 py-2 border rounded text-sm" required />
                  <input type="datetime-local" value={bkEnd} onChange={(e) => setBkEnd(e.target.value)} className="w-full px-3 py-2 border rounded text-sm" required />
                  <input type="number" min="0" placeholder="Advance Payment (₹, optional)" value={bkAdvance} onChange={(e) => setBkAdvance(e.target.value)} className="w-full px-3 py-2 border rounded text-sm" />
                  <button type="submit" className="w-full py-2 bg-emerald-600 text-white rounded-lg text-sm font-medium">Submit Booking Request</button>
                </form>
              </div>
            )}

            {tab === 'bookings' && (
              <div className="bg-white p-5 rounded-xl border shadow-sm space-y-3">
                <h2 className="font-semibold text-slate-800">My Bookings &amp; Queue Tracking</h2>
                {data.bookings.length === 0 && <p className="text-sm text-slate-500">No bookings yet.</p>}
                {data.bookings.map((b: any) => (
                  <div key={b.id} className="p-3 border rounded-lg flex flex-wrap justify-between items-center gap-2 text-sm">
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="font-semibold">{b.equipment_type_name}</span>
                        <StatusBadge status={b.status} />
                        <span className="text-xs text-slate-500">Queue #{b.queue_position ?? '-'}</span>
                        {b.rating && <span className="text-xs text-amber-600 font-semibold">★ {b.rating}/5</span>}
                      </div>
                      <p className="text-xs text-slate-500">
                        {new Date(b.start_at).toLocaleString()} • ₹{b.quoted_rate}/{b.billing_basis}
                        {Number(b.advance_amount) > 0 && ` • Advance: ₹${b.advance_amount} (${b.advance_status})`}
                      </p>
                    </div>
                    <div className="flex gap-2">
                      {b.status === 'COMPLETED' && !b.farmer_confirmed && (
                        <button onClick={() => handleConfirm(b.id)} className="px-3 py-1 bg-emerald-600 text-white rounded text-xs">Confirm Work</button>
                      )}
                      {['COMPLETED', 'INVOICED', 'PAID'].includes(b.status) && !b.rating && (
                        <button onClick={() => handleRate(b.id)} className="px-3 py-1 bg-amber-500 text-white rounded text-xs">Rate Service</button>
                      )}
                      {['CONFIRMED', 'ASSIGNED', 'RESCHEDULED'].includes(b.status) && (
                        <button onClick={() => handleCancel(b.id)} className="px-3 py-1 bg-red-100 text-red-700 rounded text-xs">Cancel</button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}

            {tab === 'invoices' && (
              <div className="space-y-6">
                <div className="bg-white p-5 rounded-xl border shadow-sm space-y-3">
                  <h2 className="font-semibold text-slate-800">My Invoices ({data.invoices.length})</h2>
                  {data.invoices.length === 0 && <p className="text-sm text-slate-500">No invoices yet.</p>}
                  {data.invoices.map((inv: any) => (
                    <div key={inv.id} className="p-3 border rounded-lg flex justify-between items-center text-sm">
                      <div>
                        <div className="flex items-center gap-2"><span className="font-medium">{inv.invoice_number}</span><StatusBadge status={inv.status} /></div>
                        <p className="text-xs text-slate-500">Total: ₹{inv.total_amount} | Paid: ₹{inv.paid_amount}</p>
                      </div>
                      <button onClick={() => handlePrintReceipt(inv.id)} className="px-3 py-1 bg-slate-800 text-white rounded text-xs">View / Print PDF</button>
                    </div>
                  ))}
                </div>
                <div className="bg-white p-5 rounded-xl border shadow-sm space-y-3">
                  <h2 className="font-semibold text-slate-800">My Refunds ({data.refunds.length})</h2>
                  {data.refunds.length === 0 && <p className="text-sm text-slate-500">No refunds recorded.</p>}
                  {data.refunds.map((r: any) => (
                    <div key={r.id} className="p-3 border rounded-lg flex justify-between items-center text-sm">
                      <span>{r.source_type} — ₹{r.amount} ({r.method})</span>
                      <StatusBadge status={r.status} />
                    </div>
                  ))}
                </div>
              </div>
            )}

            {tab === 'complaints' && (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                <form onSubmit={handleComplaint} className="bg-white p-5 rounded-xl border shadow-sm space-y-3 h-fit">
                  <h2 className="font-semibold text-slate-800">Submit Complaint / Grievance</h2>
                  <select value={compCat} onChange={(e) => setCompCat(e.target.value)} className="w-full px-3 py-2 border rounded text-sm">
                    <option value="BOOKING">Booking</option>
                    <option value="DELAY">Machine Delay</option>
                    <option value="MEASUREMENT">Field Measurement</option>
                    <option value="OPERATOR">Operator Behaviour</option>
                    <option value="BILLING">Billing / Charges</option>
                    <option value="REFUND">Refund / Deposit</option>
                    <option value="OTHER">Other</option>
                  </select>
                  <textarea rows={4} placeholder="Describe your issue..." value={compDesc} onChange={(e) => setCompDesc(e.target.value)} className="w-full px-3 py-2 border rounded text-sm" required />
                  <button type="submit" className="w-full py-2 bg-red-600 text-white rounded-lg text-sm font-medium">Submit Complaint</button>
                </form>
                <div className="bg-white p-5 rounded-xl border shadow-sm space-y-2">
                  <h2 className="font-semibold text-slate-800">My Complaints ({data.complaints.length})</h2>
                  {data.complaints.map((c: any) => (
                    <div key={c.id} className="p-3 border rounded-lg text-sm space-y-1">
                      <div className="flex justify-between items-center">
                        <span className="font-semibold">{c.category}</span>
                        <StatusBadge status={c.status} />
                      </div>
                      <p className="text-xs text-slate-700">{c.description}</p>
                      {c.staff_response && <p className="text-xs text-emerald-700 bg-emerald-50 p-2 rounded">Staff: {c.staff_response}</p>}
                    </div>
                  ))}
                </div>
              </div>
            )}
          </>
        )}
      </main>
    </div>
  );
}
