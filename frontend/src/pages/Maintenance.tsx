import { apiFetch } from '../services/api';
import { StatusBadge } from '../components/StatusBadge';
import type { Equipment, MaintenanceRecord, SparePart } from '../types';

interface Props {
  token: string;
  equipment: Equipment[];
  records: MaintenanceRecord[];
  parts: SparePart[];
  onRefresh: () => void;
  notify: (type: 'success' | 'error', text: string) => void;
}

export function MaintenancePage({ token, equipment, records, parts, onRefresh, notify }: Props) {
  const dueSoon = equipment.filter((e) => Number(e.next_service_hour) - Number(e.hour_meter) <= 25);

  async function handleBreakdown(eqId: string) {
    const desc = window.prompt('Describe breakdown / service issue:', 'Hydraulic pipe leak');
    if (!desc) return;
    const mech = window.prompt('Assign mechanic name:', 'Raju Mechanic') || undefined;
    try {
      const res: any = await apiFetch(
        '/maintenance',
        {
          method: 'POST',
          body: JSON.stringify({ equipment_id: eqId, description: desc, cost: 1500, mechanic_name: mech, mark_unavailable: true }),
        },
        token
      );
      notify('success', `Breakdown logged. ${res.waiting_farmers_notified || 0} waiting farmers notified.`);
      onRefresh();
    } catch (err: any) {
      notify('error', err.message);
    }
  }

  async function handleComplete(id: string) {
    try {
      await apiFetch(`/maintenance/${id}/complete`, { method: 'POST', body: JSON.stringify({ next_service_interval_hours: 250 }) }, token);
      notify('success', 'Maintenance completed and machine restored to AVAILABLE.');
      onRefresh();
    } catch (err: any) {
      notify('error', err.message);
    }
  }

  return (
    <div className="space-y-6">
      {dueSoon.length > 0 && (
        <div className="bg-amber-50 border border-amber-200 p-4 rounded-xl">
          <h3 className="font-semibold text-amber-900 text-sm mb-2">Engine-Hour Service Due Alerts ({dueSoon.length})</h3>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-2 text-xs">
            {dueSoon.map((eq) => (
              <div key={eq.id} className="bg-white p-2 rounded border flex justify-between items-center">
                <span><strong>{eq.asset_code}</strong> ({eq.name}) — {eq.hour_meter}h / {eq.next_service_hour}h</span>
                <button onClick={() => handleBreakdown(eq.id)} className="px-2 py-1 bg-amber-600 text-white rounded">Schedule Service</button>
              </div>
            ))}
          </div>
        </div>
      )}

      <div className="bg-white p-5 rounded-xl border shadow-sm">
        <h2 className="font-semibold text-slate-800 mb-3">Fleet Status & Breakdowns</h2>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          {equipment.map((eq) => (
            <div key={eq.id} className="p-3 border rounded-lg flex items-center justify-between text-sm">
              <div>
                <div className="flex items-center gap-2">
                  <span className="font-medium">{eq.asset_code} — {eq.name}</span>
                  <StatusBadge status={eq.status} />
                </div>
                <p className="text-xs text-slate-500">Hour Meter: {eq.hour_meter}h • Next Service: {eq.next_service_hour}h</p>
              </div>
              {eq.status === 'AVAILABLE' && (
                <button onClick={() => handleBreakdown(eq.id)} className="px-3 py-1.5 bg-red-600 text-white rounded-lg text-xs">
                  Report Breakdown
                </button>
              )}
            </div>
          ))}
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="bg-white p-5 rounded-xl border shadow-sm space-y-2">
          <h2 className="font-semibold text-slate-800 mb-2">Maintenance History ({records.length})</h2>
          {records.map((r) => (
            <div key={r.id} className="p-3 border rounded-lg flex justify-between items-center text-sm">
              <div>
                <div className="flex items-center gap-2">
                  <span className="font-medium">{r.description}</span>
                  <StatusBadge status={r.status} />
                </div>
                <p className="text-xs text-slate-500">Cost: ₹{r.cost} {r.mechanic_name ? `• Mechanic: ${r.mechanic_name}` : ''}</p>
              </div>
              {r.status === 'OPEN' && (
                <button onClick={() => handleComplete(r.id)} className="px-2.5 py-1 bg-emerald-600 text-white rounded text-xs">Complete</button>
              )}
            </div>
          ))}
        </div>

        <div className="bg-white p-5 rounded-xl border shadow-sm space-y-2">
          <h2 className="font-semibold text-slate-800 mb-2">Spare Parts Inventory ({parts.length})</h2>
          {parts.length === 0 && <p className="text-xs text-slate-500">No spare parts added yet.</p>}
          {parts.map((p) => (
            <div key={p.id} className="p-3 border rounded-lg flex justify-between items-center text-sm">
              <div>
                <p className="font-medium">{p.name} <span className="text-xs text-slate-400">({p.sku})</span></p>
                <p className="text-xs text-slate-500">₹{p.unit_cost}/unit • Reorder at {p.reorder_level}</p>
              </div>
              <span className={`px-2 py-0.5 rounded text-xs font-semibold ${p.low_stock ? 'bg-red-100 text-red-700' : 'bg-emerald-100 text-emerald-700'}`}>
                {p.stock_qty} in stock
              </span>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
