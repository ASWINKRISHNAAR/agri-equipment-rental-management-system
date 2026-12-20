import React, { useEffect, useState } from 'react';
import { apiFetch } from '../services/api';
import { StatusBadge } from '../components/StatusBadge';
import type { Equipment, EquipmentType } from '../types';

interface RateCardItem {
  id: string;
  equipment_type_id: string;
  equipment_type_name: string;
  billing_basis: string;
  rate_amount: string;
  is_group_rate: boolean;
  effective_from: string;
  effective_to: string | null;
}

interface EquipmentSummary {
  id: string;
  asset_code: string;
  name: string;
  brand?: string | null;
  model_name?: string | null;
  condition: string;
  purchase_date?: string | null;
  purchase_cost?: string | null;
  status: string;
  hour_meter: string;
  next_service_hour: string;
  total_revenue: string;
  total_fuel_cost: string;
  total_maintenance_cost: string;
  net_contribution: string;
  allowed_next_statuses: string[];
  bookings: {
    id: string;
    farmer_name: string;
    start_at: string;
    end_at: string;
    status: string;
    quoted_rate: string;
    billing_basis: string;
  }[];
}

interface Props {
  token: string;
  eqTypes: EquipmentType[];
  equipment: Equipment[];
  onRefresh: () => void;
  notify: (type: 'success' | 'error', text: string) => void;
}

export function RatesPage({ token, eqTypes, equipment, onRefresh, notify }: Props) {
  const [history, setHistory] = useState<RateCardItem[]>([]);
  const [svcName, setSvcName] = useState('');
  const [svcBasis, setSvcBasis] = useState<'hour' | 'acre' | 'day'>('day');
  const [svcRate, setSvcRate] = useState('300');
  const [svcSmallTool, setSvcSmallTool] = useState(true);

  const [assetCode, setAssetCode] = useState('');
  const [assetName, setAssetName] = useState('');
  const [assetBrand, setAssetBrand] = useState('');
  const [assetModel, setAssetModel] = useState('');
  const [assetPurchaseDate, setAssetPurchaseDate] = useState('');
  const [assetPurchaseCost, setAssetPurchaseCost] = useState('');
  const [assetTypeId, setAssetTypeId] = useState(eqTypes[0]?.id || '');

  const [editingEq, setEditingEq] = useState<Equipment | null>(null);
  const [editName, setEditName] = useState('');
  const [editBrand, setEditBrand] = useState('');
  const [editModel, setEditModel] = useState('');
  const [editCondition, setEditCondition] = useState('GOOD');
  const [editHourMeter, setEditHourMeter] = useState('');
  const [editNextService, setEditNextService] = useState('');
  const [editPurchaseCost, setEditPurchaseCost] = useState('');
  const [editPurchaseDate, setEditPurchaseDate] = useState('');

  const [summary, setSummary] = useState<EquipmentSummary | null>(null);

  async function loadHistory() {
    try {
      const data = await apiFetch<RateCardItem[]>('/rate-cards', {}, token);
      setHistory(data);
    } catch {
      // ignore
    }
  }

  useEffect(() => {
    loadHistory();
  }, [token]);

  async function handleUpdateRate(t: EquipmentType, isGroup: boolean) {
    const label = isGroup ? `special GROUP rate for ${t.name}` : `new standard rate for ${t.name}`;
    const input = window.prompt(`Enter ${label} (₹/${t.billing_basis}):`, t.default_rate);
    if (!input) return;
    const rate = Number(input);
    if (isNaN(rate) || rate <= 0) {
      notify('error', 'Rate must be a positive number.');
      return;
    }
    try {
      await apiFetch(
        `/equipment-types/${t.id}/rate`,
        {
          method: 'PATCH',
          body: JSON.stringify({ default_rate: rate, billing_basis: t.billing_basis, is_group_rate: isGroup }),
        },
        token
      );
      notify('success', `${isGroup ? 'Group' : 'Standard'} rate for ${t.name} updated to ₹${rate}/${t.billing_basis}. Old bookings keep their original rate.`);
      onRefresh();
      loadHistory();
    } catch (err: any) {
      notify('error', err.message);
    }
  }

  async function handleAddService(e: React.FormEvent) {
    e.preventDefault();
    try {
      await apiFetch(
        '/equipment-types',
        {
          method: 'POST',
          body: JSON.stringify({
            name: svcName,
            billing_basis: svcBasis,
            default_rate: Number(svcRate),
            is_small_tool: svcSmallTool,
          }),
        },
        token
      );
      setSvcName('');
      notify('success', `Service "${svcName}" added with rate ₹${svcRate}/${svcBasis}.`);
      onRefresh();
      loadHistory();
    } catch (err: any) {
      notify('error', err.message);
    }
  }

  async function handleAddAsset(e: React.FormEvent) {
    e.preventDefault();
    try {
      await apiFetch(
        '/equipment',
        {
          method: 'POST',
          body: JSON.stringify({
            equipment_type_id: assetTypeId || eqTypes[0]?.id,
            asset_code: assetCode,
            name: assetName,
            brand: assetBrand || null,
            model_name: assetModel || null,
            purchase_date: assetPurchaseDate ? new Date(assetPurchaseDate).toISOString() : null,
            purchase_cost: assetPurchaseCost ? Number(assetPurchaseCost) : null,
          }),
        },
        token
      );
      setAssetCode('');
      setAssetName('');
      setAssetBrand('');
      setAssetModel('');
      setAssetPurchaseDate('');
      setAssetPurchaseCost('');
      notify('success', `Equipment ${assetCode} added to fleet.`);
      onRefresh();
    } catch (err: any) {
      notify('error', err.message);
    }
  }

  function startEdit(eq: Equipment) {
    setEditingEq(eq);
    setEditName(eq.name);
    setEditBrand(eq.brand || '');
    setEditModel(eq.model_name || '');
    setEditCondition(eq.condition || 'GOOD');
    setEditHourMeter(eq.hour_meter);
    setEditNextService(eq.next_service_hour);
    setEditPurchaseCost(eq.purchase_cost || '');
    setEditPurchaseDate(eq.purchase_date ? eq.purchase_date.slice(0, 10) : '');
  }

  async function handleSaveEdit(e: React.FormEvent) {
    e.preventDefault();
    if (!editingEq) return;
    try {
      await apiFetch(
        `/equipment/${editingEq.id}`,
        {
          method: 'PATCH',
          body: JSON.stringify({
            name: editName,
            brand: editBrand || null,
            model_name: editModel || null,
            condition: editCondition,
            hour_meter: Number(editHourMeter),
            next_service_hour: Number(editNextService),
            purchase_cost: editPurchaseCost ? Number(editPurchaseCost) : null,
            purchase_date: editPurchaseDate ? new Date(editPurchaseDate).toISOString() : null,
          }),
        },
        token
      );
      notify('success', `${editingEq.asset_code} updated.`);
      setEditingEq(null);
      onRefresh();
      if (summary?.id === editingEq.id) loadSummary(editingEq.id);
    } catch (err: any) {
      notify('error', err.message);
    }
  }

  async function loadSummary(eqId: string) {
    try {
      const data = await apiFetch<EquipmentSummary>(`/equipment/${eqId}/summary`, {}, token);
      setSummary(data);
    } catch (err: any) {
      notify('error', err.message);
    }
  }

  async function handleStatusChange(eqId: string, nextStatus: string) {
    try {
      await apiFetch(`/equipment/${eqId}/status?status_value=${encodeURIComponent(nextStatus)}`, { method: 'PATCH' }, token);
      notify('success', `Equipment status updated to ${nextStatus}.`);
      onRefresh();
      if (summary?.id === eqId) loadSummary(eqId);
    } catch (err: any) {
      notify('error', err.message);
    }
  }

  return (
    <div className="space-y-6">
      <div className="bg-white p-5 rounded-xl border shadow-sm">
        <h2 className="font-semibold text-slate-800 mb-1">Configurable Rental Rate Cards</h2>
        <p className="text-xs text-slate-500 mb-4">
          Updating a rate saves a new entry in Price History. Past bookings and invoices retain the exact rate agreed at booking time.
        </p>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          {eqTypes.map((t) => (
            <div key={t.id} className="p-4 border rounded-lg flex items-center justify-between gap-3">
              <div>
                <p className="font-semibold text-slate-900">{t.name}</p>
                <p className="text-sm text-emerald-700 font-medium">
                  ₹{t.default_rate} / {t.billing_basis}
                  {t.is_small_tool && <span className="ml-2 text-xs text-amber-700 bg-amber-50 px-2 py-0.5 rounded">₹1,000 Deposit</span>}
                </p>
              </div>
              <div className="flex gap-2">
                <button onClick={() => handleUpdateRate(t, false)} className="px-2.5 py-1.5 bg-emerald-600 text-white rounded-lg text-xs">
                  Update Rate
                </button>
                <button onClick={() => handleUpdateRate(t, true)} className="px-2.5 py-1.5 bg-purple-600 text-white rounded-lg text-xs">
                  Set Group Rate
                </button>
              </div>
            </div>
          ))}
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <form onSubmit={handleAddService} className="bg-white p-5 rounded-xl border shadow-sm space-y-3">
          <h3 className="font-semibold text-slate-800">Add New Equipment Service & Rate</h3>
          <input placeholder="Service Name (e.g., Water Pump)" value={svcName} onChange={(e) => setSvcName(e.target.value)} className="w-full px-3 py-2 border rounded-lg text-sm" required />
          <div className="grid grid-cols-2 gap-2">
            <select value={svcBasis} onChange={(e) => setSvcBasis(e.target.value as 'hour' | 'acre' | 'day')} className="px-3 py-2 border rounded-lg text-sm">
              <option value="hour">Per Hour</option>
              <option value="acre">Per Acre</option>
              <option value="day">Per Day</option>
            </select>
            <input type="number" step="1" placeholder="Rate (₹)" value={svcRate} onChange={(e) => setSvcRate(e.target.value)} className="px-3 py-2 border rounded-lg text-sm" required />
          </div>
          <label className="flex items-center gap-2 text-sm text-slate-700">
            <input type="checkbox" checked={svcSmallTool} onChange={(e) => setSvcSmallTool(e.target.checked)} />
            Small Tool (requires ₹1,000 refundable deposit)
          </label>
          <button type="submit" className="w-full py-2 bg-emerald-600 text-white rounded-lg text-sm font-medium">Add Service</button>
        </form>

        <form onSubmit={handleAddAsset} className="bg-white p-5 rounded-xl border shadow-sm space-y-3">
          <h3 className="font-semibold text-slate-800">Add Machine / Tool to Fleet</h3>
          <select value={assetTypeId || eqTypes[0]?.id || ''} onChange={(e) => setAssetTypeId(e.target.value)} className="w-full px-3 py-2 border rounded-lg text-sm">
            {eqTypes.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
          </select>
          <div className="grid grid-cols-2 gap-2">
            <input placeholder="Asset Code (e.g., TR-03)" value={assetCode} onChange={(e) => setAssetCode(e.target.value)} className="px-3 py-2 border rounded-lg text-sm" required />
            <input placeholder="Display Name" value={assetName} onChange={(e) => setAssetName(e.target.value)} className="px-3 py-2 border rounded-lg text-sm" required />
          </div>
          <div className="grid grid-cols-2 gap-2">
            <input placeholder="Brand (e.g., Mahindra)" value={assetBrand} onChange={(e) => setAssetBrand(e.target.value)} className="px-3 py-2 border rounded-lg text-sm" />
            <input placeholder="Model (e.g., 575 DI)" value={assetModel} onChange={(e) => setAssetModel(e.target.value)} className="px-3 py-2 border rounded-lg text-sm" />
          </div>
          <div className="grid grid-cols-2 gap-2">
            <input type="date" placeholder="Purchase Date" value={assetPurchaseDate} onChange={(e) => setAssetPurchaseDate(e.target.value)} className="px-3 py-2 border rounded-lg text-sm" />
            <input type="number" step="1" placeholder="Purchase Cost (₹)" value={assetPurchaseCost} onChange={(e) => setAssetPurchaseCost(e.target.value)} className="px-3 py-2 border rounded-lg text-sm" />
          </div>
          <button type="submit" className="w-full py-2 bg-slate-800 text-white rounded-lg text-sm font-medium">Add Asset</button>
        </form>
      </div>

      <div className="bg-white p-5 rounded-xl border shadow-sm space-y-3">
        <h3 className="font-semibold text-slate-800">Fleet Asset Management ({equipment.length})</h3>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          {equipment.map((eq) => (
            <div key={eq.id} className="p-4 border rounded-lg space-y-2 text-sm">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <div className="flex items-center gap-2">
                    <span className="font-semibold text-slate-900">{eq.asset_code} — {eq.name}</span>
                    <StatusBadge status={eq.status} />
                  </div>
                  <p className="text-xs text-slate-500">
                    {eq.brand || '—'} {eq.model_name || ''} • Condition: {eq.condition || 'GOOD'} • Meter: {eq.hour_meter}h / Service: {eq.next_service_hour}h
                  </p>
                  {eq.purchase_cost && (
                    <p className="text-xs text-slate-500">
                      Purchased: {eq.purchase_date ? eq.purchase_date.slice(0, 10) : '—'} • Cost: ₹{eq.purchase_cost}
                    </p>
                  )}
                </div>
              </div>
              <div className="flex flex-wrap gap-2">
                <button onClick={() => startEdit(eq)} className="px-2.5 py-1 bg-slate-100 hover:bg-slate-200 rounded text-xs font-medium">
                  Edit Details
                </button>
                <button onClick={() => loadSummary(eq.id)} className="px-2.5 py-1 bg-emerald-600 hover:bg-emerald-700 text-white rounded text-xs font-medium">
                  History &amp; Revenue
                </button>
              </div>
            </div>
          ))}
        </div>
      </div>

      {editingEq && (
        <form onSubmit={handleSaveEdit} className="bg-slate-50 p-5 rounded-xl border border-slate-300 space-y-3">
          <div className="flex justify-between items-center">
            <h3 className="font-semibold text-slate-800">Edit {editingEq.asset_code}</h3>
            <button type="button" onClick={() => setEditingEq(null)} className="text-xs text-slate-500 underline">Cancel</button>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-sm">
            <input placeholder="Name" value={editName} onChange={(e) => setEditName(e.target.value)} className="px-3 py-2 border rounded-lg bg-white" required />
            <input placeholder="Brand" value={editBrand} onChange={(e) => setEditBrand(e.target.value)} className="px-3 py-2 border rounded-lg bg-white" />
            <input placeholder="Model" value={editModel} onChange={(e) => setEditModel(e.target.value)} className="px-3 py-2 border rounded-lg bg-white" />
            <select value={editCondition} onChange={(e) => setEditCondition(e.target.value)} className="px-3 py-2 border rounded-lg bg-white">
              <option value="NEW">NEW</option>
              <option value="GOOD">GOOD</option>
              <option value="FAIR">FAIR</option>
              <option value="NEEDS_REPAIR">NEEDS_REPAIR</option>
            </select>
            <input type="number" step="0.1" placeholder="Hour Meter" value={editHourMeter} onChange={(e) => setEditHourMeter(e.target.value)} className="px-3 py-2 border rounded-lg bg-white" required />
            <input type="number" step="0.1" placeholder="Next Service Hour" value={editNextService} onChange={(e) => setEditNextService(e.target.value)} className="px-3 py-2 border rounded-lg bg-white" required />
            <input type="date" value={editPurchaseDate} onChange={(e) => setEditPurchaseDate(e.target.value)} className="px-3 py-2 border rounded-lg bg-white" />
            <input type="number" step="1" placeholder="Purchase Cost (₹)" value={editPurchaseCost} onChange={(e) => setEditPurchaseCost(e.target.value)} className="px-3 py-2 border rounded-lg bg-white" />
          </div>
          <button type="submit" className="px-4 py-2 bg-emerald-600 text-white rounded-lg text-sm font-medium">Save Equipment Changes</button>
        </form>
      )}

      {summary && (
        <div className="bg-white p-5 rounded-xl border border-emerald-200 shadow-sm space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="font-semibold text-slate-900">{summary.asset_code} — {summary.name} Summary</h3>
              <p className="text-xs text-slate-500">Status: {summary.status} • Condition: {summary.condition} • Meter: {summary.hour_meter}h</p>
            </div>
            <div className="flex items-center gap-2">
              <select
                value=""
                onChange={(e) => e.target.value && handleStatusChange(summary.id, e.target.value)}
                className="px-2.5 py-1.5 border rounded-lg text-xs"
              >
                <option value="">Change Status...</option>
                {summary.allowed_next_statuses.map((st) => (
                  <option key={st} value={st}>{st}</option>
                ))}
              </select>
              <button onClick={() => setSummary(null)} className="text-xs text-slate-500 underline">Close</button>
            </div>
          </div>

          <div className="grid grid-cols-2 md:grid-cols-4 gap-3 text-sm">
            <div className="p-3 bg-emerald-50 rounded-lg border border-emerald-100">
              <p className="text-xs text-emerald-700">Revenue</p>
              <p className="font-bold text-emerald-900">₹{summary.total_revenue}</p>
            </div>
            <div className="p-3 bg-slate-50 rounded-lg border">
              <p className="text-xs text-slate-500">Fuel Cost</p>
              <p className="font-bold">₹{summary.total_fuel_cost}</p>
            </div>
            <div className="p-3 bg-slate-50 rounded-lg border">
              <p className="text-xs text-slate-500">Maintenance</p>
              <p className="font-bold">₹{summary.total_maintenance_cost}</p>
            </div>
            <div className="p-3 bg-indigo-50 rounded-lg border border-indigo-100">
              <p className="text-xs text-indigo-700">Net Contribution</p>
              <p className="font-bold text-indigo-900">₹{summary.net_contribution}</p>
            </div>
          </div>

          <div>
            <h4 className="text-xs font-semibold uppercase text-slate-500 mb-2">Booking History ({summary.bookings.length})</h4>
            {summary.bookings.length === 0 ? (
              <p className="text-xs text-slate-500">No bookings assigned to this machine yet.</p>
            ) : (
              <div className="space-y-1.5 text-xs">
                {summary.bookings.map((b) => (
                  <div key={b.id} className="p-2 border rounded flex justify-between items-center">
                    <span><strong>{b.farmer_name}</strong> • {new Date(b.start_at).toLocaleString()} → {new Date(b.end_at).toLocaleString()}</span>
                    <StatusBadge status={b.status} />
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      <div className="bg-white p-5 rounded-xl border shadow-sm overflow-x-auto">
        <h3 className="font-semibold text-slate-800 mb-3">Rental Price History ({history.length})</h3>
        {history.length === 0 ? (
          <p className="text-xs text-slate-500">No rate changes logged yet. Click &quot;Update Rate&quot; or &quot;Set Group Rate&quot; above to record versioned rate history.</p>
        ) : (
          <table className="w-full text-sm text-left">
            <thead className="border-b text-xs uppercase text-slate-500">
              <tr>
                <th className="py-2 pr-4">Service</th>
                <th className="py-2 pr-4">Type</th>
                <th className="py-2 pr-4">Rate</th>
                <th className="py-2 pr-4">Effective From</th>
                <th className="py-2">Effective To</th>
              </tr>
            </thead>
            <tbody>
              {history.map((c) => (
                <tr key={c.id} className="border-b last:border-0">
                  <td className="py-2 pr-4 font-medium">{c.equipment_type_name}</td>
                  <td className="py-2 pr-4">{c.is_group_rate ? 'Group' : 'Standard'}</td>
                  <td className="py-2 pr-4">₹{c.rate_amount}/{c.billing_basis}</td>
                  <td className="py-2 pr-4 text-xs text-slate-500">{new Date(c.effective_from).toLocaleString()}</td>
                  <td className="py-2 text-xs text-slate-500">{c.effective_to ? new Date(c.effective_to).toLocaleString() : 'Active'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
}
