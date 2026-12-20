import React, { useEffect, useState } from 'react';
import { apiFetch } from '../services/api';
import type { EquipmentType } from '../types';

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

interface Props {
  token: string;
  eqTypes: EquipmentType[];
  onRefresh: () => void;
  notify: (type: 'success' | 'error', text: string) => void;
}

export function RatesPage({ token, eqTypes, onRefresh, notify }: Props) {
  const [history, setHistory] = useState<RateCardItem[]>([]);
  const [svcName, setSvcName] = useState('');
  const [svcBasis, setSvcBasis] = useState<'hour' | 'acre' | 'day'>('day');
  const [svcRate, setSvcRate] = useState('300');
  const [svcSmallTool, setSvcSmallTool] = useState(true);

  const [assetCode, setAssetCode] = useState('');
  const [assetName, setAssetName] = useState('');
  const [assetTypeId, setAssetTypeId] = useState(eqTypes[0]?.id || '');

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
          }),
        },
        token
      );
      setAssetCode('');
      setAssetName('');
      notify('success', `Equipment ${assetCode} added to fleet.`);
      onRefresh();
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
            <input placeholder="Model Name" value={assetName} onChange={(e) => setAssetName(e.target.value)} className="px-3 py-2 border rounded-lg text-sm" required />
          </div>
          <button type="submit" className="w-full py-2 bg-slate-800 text-white rounded-lg text-sm font-medium">Add Asset</button>
        </form>
      </div>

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
