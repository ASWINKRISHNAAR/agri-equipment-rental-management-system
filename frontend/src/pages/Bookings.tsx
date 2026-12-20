import React, { useState } from 'react';
import { apiFetch, ApiError } from '../services/api';
import { StatusBadge } from '../components/StatusBadge';
import type { Booking, Equipment, EquipmentType, Farmer, Operator } from '../types';

interface AvailabilityItem {
  equipment_id: string;
  asset_code: string;
  name: string;
  available: boolean;
  reason: string;
  next_available_at: string | null;
}

interface Props {
  token: string;
  bookings: Booking[];
  farmers: Farmer[];
  eqTypes: EquipmentType[];
  equipment: Equipment[];
  operators: Operator[];
  onRefresh: () => void;
  notify: (type: 'success' | 'error', text: string) => void;
}

export function BookingsPage({ token, bookings, farmers, eqTypes, equipment, operators, onRefresh, notify }: Props) {
  const [bkFarmer, setBkFarmer] = useState(farmers[0]?.id || '');
  const [bkField, setBkField] = useState(farmers[0]?.fields[0]?.id || '');
  const [bkType, setBkType] = useState(eqTypes[0]?.id || '');
  const [bkEquip, setBkEquip] = useState('');
  const [bkOp, setBkOp] = useState('');
  const [bkStart, setBkStart] = useState(() => new Date(Date.now() + 3600000).toISOString().slice(0, 16));
  const [bkEnd, setBkEnd] = useState(() => new Date(Date.now() + 10800000).toISOString().slice(0, 16));
  const [bkAdvance, setBkAdvance] = useState('0');
  const [bkAdvanceMethod, setBkAdvanceMethod] = useState<'UPI' | 'CASH'>('UPI');
  const [availability, setAvailability] = useState<AvailabilityItem[] | null>(null);

  const [assigningId, setAssigningId] = useState<string | null>(null);
  const [assignEq, setAssignEq] = useState(equipment[0]?.id || '');
  const [assignOp, setAssignOp] = useState(operators[0]?.id || '');

  async function handleCheckAvailability() {
    try {
      const qs = new URLSearchParams({
        start_at: new Date(bkStart).toISOString(),
        end_at: new Date(bkEnd).toISOString(),
        buffer_minutes: '30',
      });
      if (bkType) qs.set('equipment_type_id', bkType);
      const data = await apiFetch<AvailabilityItem[]>(`/equipment/availability?${qs.toString()}`, {}, token);
      setAvailability(data);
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
            farmer_id: bkFarmer || farmers[0]?.id,
            field_id: bkField || farmers[0]?.fields[0]?.id,
            equipment_type_id: bkType || eqTypes[0]?.id,
            equipment_id: bkEquip || null,
            operator_id: bkOp || null,
            start_at: new Date(bkStart).toISOString(),
            end_at: new Date(bkEnd).toISOString(),
            travel_buffer_minutes: 30,
            advance_amount: Number(bkAdvance || '0'),
            advance_method: Number(bkAdvance || '0') > 0 ? bkAdvanceMethod : null,
          }),
        },
        token
      );
      notify('success', `Booking confirmed! Queue #${bk.queue_position ?? 1} (${bk.status}).`);
      onRefresh();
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

  async function handleAssign(bookingId: string) {
    try {
      await apiFetch(
        `/bookings/${bookingId}/assign`,
        {
          method: 'POST',
          body: JSON.stringify({
            equipment_id: assignEq || equipment[0]?.id,
            operator_id: assignOp || operators[0]?.id,
          }),
        },
        token
      );
      notify('success', 'Machine & operator assigned.');
      setAssigningId(null);
      onRefresh();
    } catch (err: any) {
      notify('error', err.message);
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
      onRefresh();
    } catch (err: any) {
      notify('error', err.message);
    }
  }

  async function handleCancel(bookingId: string) {
    if (!window.confirm('Cancel this booking? Cancelled bookings release machine capacity immediately.')) return;
    try {
      await apiFetch(`/bookings/${bookingId}/cancel`, { method: 'POST' }, token);
      notify('success', 'Booking cancelled and capacity released.');
      onRefresh();
    } catch (err: any) {
      notify('error', err.message);
    }
  }

  const farmerName = (id: string) => farmers.find((f) => f.id === id)?.name || id.slice(0, 8);
  const eqLabel = (id?: string) => {
    if (!id) return 'Unassigned';
    const e = equipment.find((x) => x.id === id);
    return e ? e.asset_code : id.slice(0, 6);
  };

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <form onSubmit={handleCreateBooking} className="bg-white p-5 rounded-xl border shadow-sm space-y-3 h-fit">
          <h2 className="font-semibold text-slate-800">New Booking (Conflict-Safe)</h2>
          <select
            value={bkFarmer || farmers[0]?.id || ''}
            onChange={(e) => {
              setBkFarmer(e.target.value);
              const f = farmers.find((x) => x.id === e.target.value);
              if (f?.fields.length) setBkField(f.fields[0].id);
            }}
            className="w-full px-3 py-2 border rounded-lg text-sm"
          >
            {farmers.map((f) => <option key={f.id} value={f.id}>{f.name}</option>)}
          </select>
          <select value={bkField || farmers[0]?.fields[0]?.id || ''} onChange={(e) => setBkField(e.target.value)} className="w-full px-3 py-2 border rounded-lg text-sm">
            {(farmers.find((f) => f.id === (bkFarmer || farmers[0]?.id))?.fields || []).map((fl) => (
              <option key={fl.id} value={fl.id}>{fl.label} ({fl.area_acres} ac)</option>
            ))}
          </select>
          <select value={bkType || eqTypes[0]?.id || ''} onChange={(e) => setBkType(e.target.value)} className="w-full px-3 py-2 border rounded-lg text-sm">
            {eqTypes.map((t) => <option key={t.id} value={t.id}>{t.name} (₹{t.default_rate}/{t.billing_basis})</option>)}
          </select>
          <select value={bkEquip} onChange={(e) => setBkEquip(e.target.value)} className="w-full px-3 py-2 border rounded-lg text-sm">
            <option value="">Assign Machine Later (Waitlist/Queue)</option>
            {equipment.map((eq) => <option key={eq.id} value={eq.id}>{eq.asset_code} - {eq.name} [{eq.status}]</option>)}
          </select>
          <select value={bkOp} onChange={(e) => setBkOp(e.target.value)} className="w-full px-3 py-2 border rounded-lg text-sm">
            <option value="">Assign Operator Later</option>
            {operators.map((op) => <option key={op.id} value={op.id}>{op.name}</option>)}
          </select>
          <input type="datetime-local" value={bkStart} onChange={(e) => setBkStart(e.target.value)} className="w-full px-3 py-2 border rounded-lg text-sm" required />
          <input type="datetime-local" value={bkEnd} onChange={(e) => setBkEnd(e.target.value)} className="w-full px-3 py-2 border rounded-lg text-sm" required />
          <div className="grid grid-cols-2 gap-2">
            <input type="number" min="0" step="1" placeholder="Advance (₹)" value={bkAdvance} onChange={(e) => setBkAdvance(e.target.value)} className="px-3 py-2 border rounded-lg text-sm" />
            <select value={bkAdvanceMethod} onChange={(e) => setBkAdvanceMethod(e.target.value as 'UPI' | 'CASH')} className="px-3 py-2 border rounded-lg text-sm">
              <option value="UPI">Advance: UPI</option>
              <option value="CASH">Advance: Cash</option>
            </select>
          </div>
          <div className="grid grid-cols-2 gap-2">
            <button type="button" onClick={handleCheckAvailability} className="py-2 bg-slate-100 hover:bg-slate-200 text-slate-800 rounded-lg text-xs font-medium">
              Check Availability
            </button>
            <button type="submit" className="py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg text-xs font-medium">
              Create Booking
            </button>
          </div>
          {availability && (
            <div className="pt-2 border-t space-y-1 text-xs">
              <p className="font-semibold text-slate-700">Live Availability:</p>
              {availability.map((a) => (
                <div key={a.equipment_id} className={`p-1.5 rounded flex justify-between ${a.available ? 'bg-emerald-50 text-emerald-800' : 'bg-red-50 text-red-800'}`}>
                  <span>{a.asset_code} — {a.name}</span>
                  <span>{a.available ? 'Free' : a.next_available_at ? `Free after ${new Date(a.next_available_at).toLocaleTimeString()}` : a.reason}</span>
                </div>
              ))}
            </div>
          )}
        </form>

        <div className="lg:col-span-2 bg-white p-5 rounded-xl border shadow-sm space-y-2">
          <h2 className="font-semibold text-slate-800 mb-3">Fair Queue &amp; Schedule ({bookings.length})</h2>
          {bookings.map((b) => (
            <div key={b.id} className="p-3 border rounded-lg space-y-2 text-sm">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-medium">#{b.queue_position ?? '-'} {farmerName(b.farmer_id)}</span>
                    <StatusBadge status={b.status} />
                    <span className="text-xs text-slate-600">Machine: {eqLabel(b.equipment_id)}</span>
                    {b.group_booking_code && <span className="text-xs bg-purple-100 text-purple-800 px-2 py-0.5 rounded">{b.group_booking_code}</span>}
                  </div>
                  <p className="text-xs text-slate-500">
                    {new Date(b.start_at).toLocaleString()} → {new Date(b.end_at).toLocaleString()} • Buffer: {b.travel_buffer_minutes}m • ₹{b.quoted_rate}/{b.billing_basis}
                    {b.advance_amount && Number(b.advance_amount) > 0 && (
                      <span className="ml-2 text-emerald-700 font-medium">
                        • Advance: ₹{b.advance_amount} ({b.advance_status})
                      </span>
                    )}
                  </p>
                </div>
                {['CONFIRMED', 'ASSIGNED', 'RESCHEDULED'].includes(b.status) && (
                  <div className="flex flex-wrap gap-1.5">
                    <button onClick={() => setAssigningId(assigningId === b.id ? null : b.id)} className="px-2.5 py-1 bg-blue-600 text-white rounded text-xs">
                      Assign
                    </button>
                    <button onClick={() => handleReschedule(b.id)} className="px-2.5 py-1 bg-slate-100 hover:bg-slate-200 rounded text-xs">
                      Reschedule
                    </button>
                    <button onClick={() => handleCancel(b.id)} className="px-2.5 py-1 bg-red-100 hover:bg-red-200 text-red-700 rounded text-xs">
                      Cancel
                    </button>
                  </div>
                )}
              </div>
              {assigningId === b.id && (
                <div className="pt-2 border-t flex flex-wrap gap-2 items-center">
                  <select value={assignEq || equipment[0]?.id || ''} onChange={(e) => setAssignEq(e.target.value)} className="px-2 py-1 border rounded text-xs">
                    {equipment.map((eq) => <option key={eq.id} value={eq.id}>{eq.asset_code} — {eq.name}</option>)}
                  </select>
                  <select value={assignOp || operators[0]?.id || ''} onChange={(e) => setAssignOp(e.target.value)} className="px-2 py-1 border rounded text-xs">
                    {operators.map((op) => <option key={op.id} value={op.id}>{op.name}</option>)}
                  </select>
                  <button onClick={() => handleAssign(b.id)} className="px-3 py-1 bg-emerald-600 text-white rounded text-xs">
                    Confirm Assign
                  </button>
                </div>
              )}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
