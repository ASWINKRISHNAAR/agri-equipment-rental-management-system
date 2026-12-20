import React, { useState } from 'react';
import { apiFetch } from '../services/api';
import { StatusBadge } from '../components/StatusBadge';
import type { Enquiry, EquipmentType, Farmer } from '../types';

interface Props {
  token: string;
  enquiries: Enquiry[];
  farmers: Farmer[];
  eqTypes: EquipmentType[];
  onRefresh: () => void;
  notify: (type: 'success' | 'error', text: string) => void;
}

export function EnquiriesPage({ token, enquiries, farmers, eqTypes, onRefresh, notify }: Props) {
  const [farmerId, setFarmerId] = useState(farmers[0]?.id || '');
  const [fieldId, setFieldId] = useState(farmers[0]?.fields[0]?.id || '');
  const [typeId, setTypeId] = useState(eqTypes[0]?.id || '');
  const [source, setSource] = useState('CALL');
  const [requestedStart, setRequestedStart] = useState(() => new Date(Date.now() + 86400000).toISOString().slice(0, 16));
  const [notes, setNotes] = useState('');

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    try {
      await apiFetch(
        '/enquiries',
        {
          method: 'POST',
          body: JSON.stringify({
            farmer_id: farmerId,
            field_id: fieldId,
            requested_type_id: typeId,
            source,
            requested_start: new Date(requestedStart).toISOString(),
            notes,
          }),
        },
        token
      );
      setNotes('');
      notify('success', 'Enquiry captured so no call/message is lost.');
      onRefresh();
    } catch (err: any) {
      notify('error', err.message);
    }
  }

  async function handleConvert(enq: Enquiry) {
    const start = new Date(enq.requested_start);
    const end = new Date(start.getTime() + 2 * 3600000);
    try {
      await apiFetch(
        `/enquiries/${enq.id}/convert`,
        {
          method: 'POST',
          body: JSON.stringify({ start_at: start.toISOString(), end_at: end.toISOString() }),
        },
        token
      );
      notify('success', 'Enquiry converted into booking.');
      onRefresh();
    } catch (err: any) {
      notify('error', err.message);
    }
  }

  async function handleMarkLost(id: string) {
    const reason = window.prompt('Lost enquiry reason:', 'Booked elsewhere');
    if (!reason) return;
    try {
      await apiFetch(`/enquiries/${id}/status`, { method: 'PATCH', body: JSON.stringify({ status: 'LOST', lost_reason: reason }) }, token);
      notify('success', 'Enquiry marked LOST.');
      onRefresh();
    } catch (err: any) {
      notify('error', err.message);
    }
  }

  return (
    <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
      <form onSubmit={handleCreate} className="bg-white p-5 rounded-xl border shadow-sm space-y-3 h-fit">
        <h2 className="font-semibold text-slate-800">Capture Enquiry</h2>
        <select
          value={farmerId}
          onChange={(e) => {
            setFarmerId(e.target.value);
            const f = farmers.find((x) => x.id === e.target.value);
            if (f?.fields.length) setFieldId(f.fields[0].id);
          }}
          className="w-full px-3 py-2 border rounded-lg text-sm"
        >
          {farmers.map((f) => <option key={f.id} value={f.id}>{f.name}</option>)}
        </select>
        <select value={fieldId} onChange={(e) => setFieldId(e.target.value)} className="w-full px-3 py-2 border rounded-lg text-sm">
          {(farmers.find((f) => f.id === farmerId)?.fields || []).map((fl) => (
            <option key={fl.id} value={fl.id}>{fl.label} ({fl.area_acres} ac)</option>
          ))}
        </select>
        <select value={typeId} onChange={(e) => setTypeId(e.target.value)} className="w-full px-3 py-2 border rounded-lg text-sm">
          {eqTypes.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
        </select>
        <select value={source} onChange={(e) => setSource(e.target.value)} className="w-full px-3 py-2 border rounded-lg text-sm">
          <option value="CALL">Phone Call</option>
          <option value="MISSED_CALL">Missed Call</option>
          <option value="WHATSAPP">WhatsApp Voice/Text</option>
          <option value="WALK_IN">Walk-in</option>
        </select>
        <input type="datetime-local" value={requestedStart} onChange={(e) => setRequestedStart(e.target.value)} className="w-full px-3 py-2 border rounded-lg text-sm" required />
        <input placeholder="Notes (crop, urgency, etc.)" value={notes} onChange={(e) => setNotes(e.target.value)} className="w-full px-3 py-2 border rounded-lg text-sm" />
        <button type="submit" className="w-full py-2 bg-emerald-600 text-white rounded-lg text-sm font-medium">Save Enquiry</button>
      </form>

      <div className="lg:col-span-2 bg-white p-5 rounded-xl border shadow-sm space-y-2">
        <h2 className="font-semibold text-slate-800 mb-3">Enquiries ({enquiries.length})</h2>
        {enquiries.length === 0 && <p className="text-sm text-slate-500">No enquiries recorded yet.</p>}
        {enquiries.map((e) => (
          <div key={e.id} className="p-3 border rounded-lg flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-sm">
            <div>
              <div className="flex items-center gap-2">
                <span className="font-medium">{e.source}</span>
                <StatusBadge status={e.status} />
              </div>
              <p className="text-xs text-slate-500">
                Requested: {new Date(e.requested_start).toLocaleString()} {e.notes ? `• ${e.notes}` : ''}
                {e.lost_reason ? ` • Lost: ${e.lost_reason}` : ''}
              </p>
            </div>
            {e.status === 'ENQUIRY' && (
              <div className="flex gap-2">
                <button onClick={() => handleConvert(e)} className="px-3 py-1 bg-emerald-600 text-white rounded-lg text-xs">Convert to Booking</button>
                <button onClick={() => handleMarkLost(e.id)} className="px-3 py-1 bg-slate-200 text-slate-700 rounded-lg text-xs">Mark Lost</button>
              </div>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}
