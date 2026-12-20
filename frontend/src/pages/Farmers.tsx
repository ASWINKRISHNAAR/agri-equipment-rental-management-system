import React, { useState } from 'react';
import { apiFetch } from '../services/api';
import { StatusBadge } from '../components/StatusBadge';
import type { Farmer, Village } from '../types';

interface FarmerSummary {
  farmer_id: string;
  name: string;
  phone: string;
  total_billed: string;
  total_paid: string;
  outstanding_dues: string;
  bookings: { id: string; start_at: string; end_at: string; status: string; quoted_rate: string; billing_basis: string }[];
  invoices: { id: string; invoice_number: string; total_amount: string; paid_amount: string; status: string }[];
  payments: { id: string; amount: string; method: string; reference: string | null; received_at: string }[];
}

interface Props {
  token: string;
  farmers: Farmer[];
  villages: Village[];
  onRefresh: () => void;
  notify: (type: 'success' | 'error', text: string) => void;
}

export function FarmersPage({ token, farmers, villages, onRefresh, notify }: Props) {
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [villageId, setVillageId] = useState(villages[0]?.id || '');
  const [fieldLabel, setFieldLabel] = useState('Main Plot');
  const [fieldAcres, setFieldAcres] = useState('3.5');
  const [search, setSearch] = useState('');

  const [editing, setEditing] = useState<Farmer | null>(null);
  const [editName, setEditName] = useState('');
  const [editPhone, setEditPhone] = useState('');
  const [editVillage, setEditVillage] = useState('');

  const [summary, setSummary] = useState<FarmerSummary | null>(null);

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    try {
      const created = await apiFetch<Farmer>(
        '/farmers',
        {
          method: 'POST',
          body: JSON.stringify({ name, phone, village_id: villageId || villages[0]?.id, preferred_language: 'hi' }),
        },
        token
      );
      await apiFetch(
        `/farmers/${created.id}/fields`,
        { method: 'POST', body: JSON.stringify({ label: fieldLabel, area_acres: Number(fieldAcres), original_unit: 'acre' }) },
        token
      );
      setName('');
      setPhone('');
      notify('success', `Farmer ${created.name} & field (${fieldAcres} acres) saved.`);
      onRefresh();
    } catch (err: any) {
      notify('error', err.message);
    }
  }

  function startEdit(f: Farmer) {
    setEditing(f);
    setEditName(f.name);
    setEditPhone(f.phone);
    setEditVillage(f.village_id);
  }

  async function handleSaveEdit(e: React.FormEvent) {
    e.preventDefault();
    if (!editing) return;
    try {
      await apiFetch(
        `/farmers/${editing.id}`,
        {
          method: 'PATCH',
          body: JSON.stringify({ name: editName, phone: editPhone, village_id: editVillage }),
        },
        token
      );
      notify('success', `Farmer ${editName} updated.`);
      setEditing(null);
      onRefresh();
    } catch (err: any) {
      notify('error', err.message);
    }
  }

  async function loadSummary(id: string) {
    try {
      const data = await apiFetch<FarmerSummary>(`/farmers/${id}/summary`, {}, token);
      setSummary(data);
    } catch (err: any) {
      notify('error', err.message);
    }
  }

  const filtered = farmers.filter(
    (f) => f.name.toLowerCase().includes(search.toLowerCase()) || f.phone.includes(search)
  );

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <form onSubmit={handleCreate} className="bg-white p-5 rounded-xl border shadow-sm space-y-3 h-fit">
          <h2 className="font-semibold text-slate-800">Register Farmer &amp; Field</h2>
          <input placeholder="Farmer Name" value={name} onChange={(e) => setName(e.target.value)} className="w-full px-3 py-2 border rounded-lg text-sm" required />
          <input placeholder="Phone" value={phone} onChange={(e) => setPhone(e.target.value)} className="w-full px-3 py-2 border rounded-lg text-sm" required />
          <select value={villageId || villages[0]?.id || ''} onChange={(e) => setVillageId(e.target.value)} className="w-full px-3 py-2 border rounded-lg text-sm">
            {villages.map((v) => <option key={v.id} value={v.id}>{v.name} ({v.travel_minutes_from_hub}m buffer)</option>)}
          </select>
          <div className="grid grid-cols-2 gap-2">
            <input placeholder="Field Label" value={fieldLabel} onChange={(e) => setFieldLabel(e.target.value)} className="px-3 py-2 border rounded-lg text-sm" required />
            <input type="number" step="0.1" placeholder="Area (Acres)" value={fieldAcres} onChange={(e) => setFieldAcres(e.target.value)} className="px-3 py-2 border rounded-lg text-sm" required />
          </div>
          <button type="submit" className="w-full py-2 bg-emerald-600 text-white rounded-lg text-sm font-medium">Save Farmer</button>
        </form>

        <div className="lg:col-span-2 bg-white p-5 rounded-xl border shadow-sm space-y-3">
          <div className="flex justify-between items-center gap-2">
            <h2 className="font-semibold text-slate-800">Registered Farmers ({filtered.length})</h2>
            <input placeholder="Search name/phone..." value={search} onChange={(e) => setSearch(e.target.value)} className="px-3 py-1.5 border rounded-lg text-sm" />
          </div>
          <div className="space-y-2">
            {filtered.map((f) => (
              <div key={f.id} className="p-3 border rounded-lg flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-sm">
                <div>
                  <p className="font-medium">{f.name} <span className="text-slate-500">({f.phone})</span></p>
                  <p className="text-xs text-slate-500">Fields: {f.fields.map((fl) => `${fl.label} (${fl.area_acres} ac)`).join(', ') || 'None'}</p>
                </div>
                <div className="flex gap-2">
                  <button onClick={() => startEdit(f)} className="px-2.5 py-1 bg-slate-100 hover:bg-slate-200 rounded text-xs">Edit</button>
                  <button onClick={() => loadSummary(f.id)} className="px-2.5 py-1 bg-emerald-600 hover:bg-emerald-700 text-white rounded text-xs">History &amp; Dues</button>
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>

      {editing && (
        <form onSubmit={handleSaveEdit} className="bg-slate-50 p-5 rounded-xl border border-slate-300 space-y-3">
          <div className="flex justify-between items-center">
            <h3 className="font-semibold text-slate-800">Edit Farmer: {editing.name}</h3>
            <button type="button" onClick={() => setEditing(null)} className="text-xs text-slate-500 underline">Cancel</button>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-sm">
            <input value={editName} onChange={(e) => setEditName(e.target.value)} className="px-3 py-2 border rounded-lg bg-white" required />
            <input value={editPhone} onChange={(e) => setEditPhone(e.target.value)} className="px-3 py-2 border rounded-lg bg-white" required />
            <select value={editVillage} onChange={(e) => setEditVillage(e.target.value)} className="px-3 py-2 border rounded-lg bg-white">
              {villages.map((v) => <option key={v.id} value={v.id}>{v.name}</option>)}
            </select>
          </div>
          <button type="submit" className="px-4 py-2 bg-emerald-600 text-white rounded-lg text-sm font-medium">Save Changes</button>
        </form>
      )}

      {summary && (
        <div className="bg-white p-5 rounded-xl border border-emerald-200 shadow-sm space-y-4">
          <div className="flex justify-between items-center">
            <div>
              <h3 className="font-semibold text-slate-900">{summary.name} — Financial &amp; Booking History</h3>
              <p className="text-xs text-slate-500">Phone: {summary.phone}</p>
            </div>
            <button onClick={() => setSummary(null)} className="text-xs text-slate-500 underline">Close</button>
          </div>

          <div className="grid grid-cols-3 gap-3 text-sm">
            <div className="p-3 bg-slate-50 rounded border"><p className="text-xs text-slate-500">Total Billed</p><p className="font-bold">₹{summary.total_billed}</p></div>
            <div className="p-3 bg-emerald-50 rounded border"><p className="text-xs text-emerald-700">Total Paid</p><p className="font-bold text-emerald-900">₹{summary.total_paid}</p></div>
            <div className="p-3 bg-amber-50 rounded border"><p className="text-xs text-amber-700">Outstanding Dues</p><p className="font-bold text-amber-900">₹{summary.outstanding_dues}</p></div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
            <div>
              <h4 className="font-semibold uppercase text-slate-500 mb-2">Bookings ({summary.bookings.length})</h4>
              <div className="space-y-1.5">
                {summary.bookings.map((b) => (
                  <div key={b.id} className="p-2 border rounded flex justify-between items-center">
                    <span>{new Date(b.start_at).toLocaleDateString()} • ₹{b.quoted_rate}/{b.billing_basis}</span>
                    <StatusBadge status={b.status} />
                  </div>
                ))}
              </div>
            </div>
            <div>
              <h4 className="font-semibold uppercase text-slate-500 mb-2">Payments ({summary.payments.length})</h4>
              <div className="space-y-1.5">
                {summary.payments.map((p) => (
                  <div key={p.id} className="p-2 border rounded flex justify-between items-center">
                    <span>{p.method} • {new Date(p.received_at).toLocaleDateString()}</span>
                    <span className="font-semibold text-emerald-700">₹{p.amount}</span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
