import React, { useEffect, useState } from 'react';
import { apiFetch } from '../services/api';
import { StatusBadge } from '../components/StatusBadge';
import type { Equipment, Farmer, ToolLoan } from '../types';

interface RefundItem {
  id: string;
  source_type: string;
  source_id: string;
  farmer_name: string;
  amount: string;
  method: string;
  reference: string | null;
  status: string;
  created_at: string;
}

interface Props {
  token: string;
  equipment: Equipment[];
  farmers: Farmer[];
  onRefresh: () => void;
  notify: (type: 'success' | 'error', text: string) => void;
}

export function ToolRentalsPage({ token, equipment, farmers, onRefresh, notify }: Props) {
  const [loans, setLoans] = useState<ToolLoan[]>([]);
  const [refunds, setRefunds] = useState<RefundItem[]>([]);
  const tools = equipment.filter((e) => e.is_small_tool);
  const [toolId, setToolId] = useState(tools[0]?.id || equipment[0]?.id || '');
  const [farmerId, setFarmerId] = useState(farmers[0]?.id || '');
  const [dueAt, setDueAt] = useState(() => new Date(Date.now() + 86400000).toISOString().slice(0, 16));
  const [deposit, setDeposit] = useState('1000');
  const [dailyRate, setDailyRate] = useState('300');

  async function loadLoans() {
    try {
      const [loanData, refData] = await Promise.all([
        apiFetch<ToolLoan[]>('/tool-loans', {}, token),
        apiFetch<RefundItem[]>('/refunds', {}, token).catch(() => []),
      ]);
      setLoans(loanData);
      setRefunds(refData);
    } catch {
      // ignore
    }
  }

  async function handleCompleteRefund(refundId: string) {
    const method = (window.prompt('Refund method (UPI, CASH, or BANK):', 'UPI') || 'UPI').toUpperCase();
    const reference = window.prompt('Refund transaction reference (UTR / Receipt #):', `${method}-REF-${Date.now()}`) || '';
    try {
      await apiFetch(
        `/refunds/${refundId}/complete`,
        { method: 'POST', body: JSON.stringify({ method, reference }) },
        token
      );
      notify('success', `Refund marked COMPLETED via ${method}.`);
      loadLoans();
      onRefresh();
    } catch (err: any) {
      notify('error', err.message);
    }
  }

  useEffect(() => {
    loadLoans();
  }, [token]);

  async function handleIssue(e: React.FormEvent) {
    e.preventDefault();
    try {
      await apiFetch(
        '/tool-loans',
        {
          method: 'POST',
          body: JSON.stringify({
            equipment_id: toolId || tools[0]?.id || equipment[0]?.id,
            farmer_id: farmerId || farmers[0]?.id,
            due_at: new Date(dueAt).toISOString(),
            deposit_amount: Number(deposit),
            daily_rate: Number(dailyRate),
          }),
        },
        token
      );
      notify('success', `Tool issued with ₹${deposit} refundable deposit.`);
      loadLoans();
      onRefresh();
    } catch (err: any) {
      notify('error', err.message);
    }
  }

  async function handleReturn(loanId: string) {
    const cond = window.prompt('Return condition (GOOD or DAMAGED):', 'DAMAGED')?.toUpperCase();
    if (cond !== 'GOOD' && cond !== 'DAMAGED') return;
    let damageNotes = '';
    let damageDeduction = 0;
    if (cond === 'DAMAGED') {
      damageNotes = window.prompt('Describe damage:', 'Broken nozzle & cracked strap') || '';
      damageDeduction = Number(window.prompt('Damage deduction (₹):', '250') || '0');
    }
    try {
      const res: any = await apiFetch(
        `/tool-loans/${loanId}/return`,
        {
          method: 'POST',
          body: JSON.stringify({
            condition: cond,
            damage_notes: damageNotes || null,
            damage_deduction: damageDeduction,
          }),
        },
        token
      );
      notify(
        'success',
        `Settled! Rent: ₹${res.rental_charge}, Late Fee: ₹${res.late_fee} (${res.late_days}d), Damage: ₹${res.damage_deduction}, Refund: ₹${res.refund_amount}.`
      );
      loadLoans();
      onRefresh();
    } catch (err: any) {
      notify('error', err.message);
    }
  }

  const farmerName = (id: string) => farmers.find((f) => f.id === id)?.name || id.slice(0, 8);
  const eqLabel = (id: string) => {
    const e = equipment.find((x) => x.id === id);
    return e ? `${e.asset_code} — ${e.name}` : id.slice(0, 8);
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
      <form onSubmit={handleIssue} className="bg-white p-5 rounded-xl border shadow-sm space-y-3 h-fit">
        <h2 className="font-semibold text-slate-800">Issue Small Tool</h2>
        <select value={toolId || tools[0]?.id || equipment[0]?.id || ''} onChange={(e) => setToolId(e.target.value)} className="w-full px-3 py-2 border rounded-lg text-sm">
          {(tools.length ? tools : equipment).map((t) => (
            <option key={t.id} value={t.id}>{t.asset_code} — {t.name} [{t.status}]</option>
          ))}
        </select>
        <select value={farmerId || farmers[0]?.id || ''} onChange={(e) => setFarmerId(e.target.value)} className="w-full px-3 py-2 border rounded-lg text-sm">
          {farmers.map((f) => <option key={f.id} value={f.id}>{f.name} ({f.phone})</option>)}
        </select>
        <input type="datetime-local" value={dueAt} onChange={(e) => setDueAt(e.target.value)} className="w-full px-3 py-2 border rounded-lg text-sm" required />
        <div className="grid grid-cols-2 gap-2">
          <input type="number" placeholder="Deposit (₹)" value={deposit} onChange={(e) => setDeposit(e.target.value)} className="px-3 py-2 border rounded-lg text-sm" required />
          <input type="number" placeholder="Daily Rate (₹)" value={dailyRate} onChange={(e) => setDailyRate(e.target.value)} className="px-3 py-2 border rounded-lg text-sm" required />
        </div>
        <button type="submit" className="w-full py-2 bg-emerald-600 text-white rounded-lg text-sm font-medium">
          Issue Tool & Hold Deposit
        </button>
      </form>

      <div className="lg:col-span-2 space-y-6">
        <div className="bg-white p-5 rounded-xl border shadow-sm space-y-3">
          <h2 className="font-semibold text-slate-800">Tool Custody &amp; Deposit Settlements ({loans.length})</h2>
          {loans.length === 0 && <p className="text-sm text-slate-500">No tool rentals issued yet.</p>}
          {loans.map((l) => (
            <div key={l.id} className="p-3 border rounded-lg flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-sm">
              <div>
                <div className="flex items-center gap-2">
                  <span className="font-medium">{eqLabel(l.equipment_id)}</span>
                  <StatusBadge status={l.status} />
                </div>
                <p className="text-xs text-slate-500">
                  Farmer: {farmerName(l.farmer_id)} • Deposit: ₹{l.deposit_amount} • Rate: ₹{l.daily_rate}/day • Due: {new Date(l.due_at).toLocaleDateString()}
                </p>
                {l.settlement && (
                  <p className="text-xs text-emerald-700 mt-1">
                    Settled — Rent: ₹{l.settlement.rental_charge} | Late Fee: ₹{l.settlement.late_fee} | Damage: ₹{l.settlement.damage_deduction} | <strong>Refund: ₹{l.settlement.refund_amount}</strong>
                  </p>
                )}
              </div>
              {l.status === 'ISSUED' && (
                <button onClick={() => handleReturn(l.id)} className="px-3 py-1.5 bg-amber-600 text-white rounded-lg text-xs">
                  Return &amp; Settle
                </button>
              )}
            </div>
          ))}
        </div>

        <div className="bg-white p-5 rounded-xl border shadow-sm space-y-3">
          <h2 className="font-semibold text-slate-800">Unified Refund Ledger — Advances &amp; Deposits ({refunds.length})</h2>
          {refunds.length === 0 && <p className="text-sm text-slate-500">No pending or completed refunds yet.</p>}
          {refunds.map((r) => (
            <div key={r.id} className="p-3 border rounded-lg flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-sm">
              <div>
                <div className="flex items-center gap-2">
                  <span className="font-medium">{r.farmer_name} — ₹{r.amount}</span>
                  <StatusBadge status={r.status} />
                  <span className="text-xs bg-slate-100 text-slate-700 px-2 py-0.5 rounded">{r.source_type}</span>
                </div>
                <p className="text-xs text-slate-500">
                  Method: {r.method} {r.reference ? `• Ref: ${r.reference}` : ''} • {new Date(r.created_at).toLocaleDateString()}
                </p>
              </div>
              {r.status === 'PENDING' && (
                <button onClick={() => handleCompleteRefund(r.id)} className="px-3 py-1.5 bg-emerald-600 text-white rounded-lg text-xs">
                  Mark Refund Paid
                </button>
              )}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
