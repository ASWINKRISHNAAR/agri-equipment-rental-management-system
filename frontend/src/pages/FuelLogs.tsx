import React, { useEffect, useState } from 'react';
import { apiFetch } from '../services/api';
import type { Equipment } from '../types';

interface FuelLogItem {
  id: string;
  equipment_id: string;
  litres: string;
  cost: string;
  filled_at: string;
}

interface Props {
  token: string;
  equipment: Equipment[];
  onRefresh: () => void;
  notify: (type: 'success' | 'error', text: string) => void;
}

export function FuelLogsPage({ token, equipment, onRefresh, notify }: Props) {
  const [logs, setLogs] = useState<FuelLogItem[]>([]);
  const [eqId, setEqId] = useState(equipment[0]?.id || '');
  const [litres, setLitres] = useState('25');
  const [cost, setCost] = useState('2400');

  async function loadLogs() {
    try {
      const data = await apiFetch<FuelLogItem[]>('/fuel-logs', {}, token);
      setLogs(data);
    } catch {
      // ignore
    }
  }

  useEffect(() => {
    loadLogs();
  }, [token]);

  async function handleAdd(e: React.FormEvent) {
    e.preventDefault();
    try {
      await apiFetch(
        '/fuel-logs',
        {
          method: 'POST',
          body: JSON.stringify({
            equipment_id: eqId || equipment[0]?.id,
            litres: Number(litres),
            cost: Number(cost),
          }),
        },
        token
      );
      notify('success', `Logged ${litres}L diesel (₹${cost}).`);
      loadLogs();
      onRefresh();
    } catch (err: any) {
      notify('error', err.message);
    }
  }

  const eqLabel = (id: string) => {
    const e = equipment.find((x) => x.id === id);
    return e ? `${e.asset_code} — ${e.name}` : id.slice(0, 8);
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
      <form onSubmit={handleAdd} className="bg-white p-5 rounded-xl border shadow-sm space-y-3 h-fit">
        <h2 className="font-semibold text-slate-800">Log Diesel / Fuel Refill</h2>
        <select value={eqId || equipment[0]?.id || ''} onChange={(e) => setEqId(e.target.value)} className="w-full px-3 py-2 border rounded-lg text-sm">
          {equipment.map((e) => <option key={e.id} value={e.id}>{e.asset_code} — {e.name}</option>)}
        </select>
        <div className="grid grid-cols-2 gap-2">
          <input type="number" step="0.1" placeholder="Litres" value={litres} onChange={(e) => setLitres(e.target.value)} className="px-3 py-2 border rounded-lg text-sm" required />
          <input type="number" step="1" placeholder="Cost (₹)" value={cost} onChange={(e) => setCost(e.target.value)} className="px-3 py-2 border rounded-lg text-sm" required />
        </div>
        <button type="submit" className="w-full py-2 bg-emerald-600 text-white rounded-lg text-sm font-medium">
          Save Fuel Expense
        </button>
      </form>

      <div className="lg:col-span-2 bg-white p-5 rounded-xl border shadow-sm space-y-2">
        <h2 className="font-semibold text-slate-800 mb-3">Fuel Expense History ({logs.length})</h2>
        {logs.length === 0 && <p className="text-sm text-slate-500">No diesel logs recorded yet.</p>}
        {logs.map((l) => (
          <div key={l.id} className="p-3 border rounded-lg flex justify-between items-center text-sm">
            <div>
              <p className="font-medium">{eqLabel(l.equipment_id)}</p>
              <p className="text-xs text-slate-500">{new Date(l.filled_at).toLocaleString()}</p>
            </div>
            <div className="text-right">
              <p className="font-semibold text-slate-900">₹{l.cost}</p>
              <p className="text-xs text-slate-500">{l.litres} L</p>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
