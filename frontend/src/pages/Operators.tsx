import React, { useState } from 'react';
import { apiFetch } from '../services/api';
import { StatusBadge } from '../components/StatusBadge';
import type { Equipment, EquipmentType, Operator, OverviewReport } from '../types';

interface WorkLogItem {
  id: string;
  job_id: string;
  hours: string;
  pay_rate: string;
  amount: string;
  allocated_amount?: string;
  remaining_amount?: string;
  payment_status?: string;
  paid: boolean;
  paid_at: string | null;
}

interface PayrollStatement {
  operator_id: string;
  name: string;
  phone: string;
  hourly_wage: string;
  total_hours: string;
  gross_payable: string;
  already_paid: string;
  remaining_salary: string;
  skills: { id: string; equipment_type_id: string; equipment_type_name: string; verified: boolean }[];
  payments: { id: string; amount: string; payment_method: string; reference_number: string | null; payment_date: string }[];
}

interface Props {
  token: string;
  operators: Operator[];
  equipment: Equipment[];
  eqTypes: EquipmentType[];
  overview: OverviewReport | null;
  onRefresh: () => void;
  notify: (type: 'success' | 'error', text: string) => void;
}

export function OperatorsPage({ token, operators, equipment, eqTypes, onRefresh, notify }: Props) {
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [wage, setWage] = useState('150');
  const [assignedEqId, setAssignedEqId] = useState('');

  const [editingOp, setEditingOp] = useState<Operator | null>(null);
  const [editName, setEditName] = useState('');
  const [editPhone, setEditPhone] = useState('');
  const [editWage, setEditWage] = useState('');
  const [editStatus, setEditStatus] = useState('AVAILABLE');
  const [editEqId, setEditEqId] = useState('');

  const [historyOp, setHistoryOp] = useState<{ name: string; id: string; logs: WorkLogItem[] } | null>(null);
  const [payroll, setPayroll] = useState<PayrollStatement | null>(null);
  const [payrollPeriod, setPayrollPeriod] = useState<'all' | 'week' | 'month' | 'prev_month'>('all');
  const [newSkillTypeId, setNewSkillTypeId] = useState(eqTypes[0]?.id || '');
  const [newSkillVerified, setNewSkillVerified] = useState(false);

  const [payAmount, setPayAmount] = useState('');
  const [payMethod, setPayMethod] = useState<'UPI' | 'CASH' | 'BANK'>('UPI');
  const [payRef, setPayRef] = useState('');
  const [payIdempotencyKey, setPayIdempotencyKey] = useState('');

  async function fetchPayroll(operatorId: string, period: 'all' | 'week' | 'month' | 'prev_month') {
    const data = await apiFetch<PayrollStatement>(`/operators/${operatorId}/payroll?period=${period}`, {}, token);
    setPayroll(data);
    return data;
  }

  async function loadPayroll(op: Operator, period: 'all' | 'week' | 'month' | 'prev_month' = payrollPeriod) {
    try {
      setPayrollPeriod(period);
      const data = await fetchPayroll(op.id, period);
      setPayAmount(Number(data.remaining_salary) > 0 ? data.remaining_salary : '');
      setPayIdempotencyKey(`oppay-${op.id}-${crypto.randomUUID()}`);
    } catch (err: any) {
      notify('error', err.message);
    }
  }

  async function handlePeriodChange(period: 'all' | 'week' | 'month' | 'prev_month') {
    if (!payroll) return;
    try {
      setPayrollPeriod(period);
      const data = await fetchPayroll(payroll.operator_id, period);
      setPayAmount(Number(data.remaining_salary) > 0 ? data.remaining_salary : '');
    } catch (err: any) {
      notify('error', err.message);
    }
  }

  async function handleAddSkill() {
    if (!payroll) return;
    try {
      await apiFetch(
        `/operators/${payroll.operator_id}/skills`,
        { method: 'POST', body: JSON.stringify({ equipment_type_id: newSkillTypeId || eqTypes[0]?.id, verified: newSkillVerified }) },
        token
      );
      notify('success', `Machine qualification added (${newSkillVerified ? 'Verified' : 'Pending verification'}).`);
      await fetchPayroll(payroll.operator_id, payrollPeriod);
    } catch (err: any) {
      notify('error', err.message);
    }
  }

  async function handlePartialSalaryPayment(e: React.FormEvent) {
    e.preventDefault();
    if (!payroll) return;
    const amtNum = Number(payAmount);
    if (!amtNum || amtNum <= 0) {
      notify('error', 'Enter a valid positive payment amount.');
      return;
    }
    const idemKey = payIdempotencyKey || `oppay-${payroll.operator_id}-${crypto.randomUUID()}`;
    if (!payIdempotencyKey) setPayIdempotencyKey(idemKey);
    try {
      await apiFetch(
        '/operator-payments',
        {
          method: 'POST',
          body: JSON.stringify({
            operator_id: payroll.operator_id,
            amount: amtNum,
            payment_method: payMethod,
            reference_number: payRef || null,
            idempotency_key: idemKey,
          }),
        },
        token
      );
      notify('success', `Recorded salary payment of ₹${amtNum} via ${payMethod}.`);
      setPayRef('');
      setPayIdempotencyKey(`oppay-${payroll.operator_id}-${crypto.randomUUID()}`);
      const updated = await fetchPayroll(payroll.operator_id, payrollPeriod);
      setPayAmount(Number(updated.remaining_salary) > 0 ? updated.remaining_salary : '');
      onRefresh();
    } catch (err: any) {
      notify('error', err.message);
    }
  }

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    try {
      const created: any = await apiFetch(
        '/operators',
        {
          method: 'POST',
          body: JSON.stringify({
            name,
            phone,
            hourly_wage: Number(wage),
            assigned_equipment_id: assignedEqId || null,
          }),
        },
        token
      );
      setName('');
      setPhone('');
      setWage('150');
      setAssignedEqId('');
      if (created?.temporary_password) {
        notify('success', `Operator ${created.name} added. Temporary login password (save now): ${created.temporary_password}`);
      } else {
        notify('success', `Operator ${created.name} added.`);
      }
      onRefresh();
    } catch (err: any) {
      notify('error', err.message);
    }
  }

  function startEdit(op: Operator) {
    setEditingOp(op);
    setEditName(op.name);
    setEditPhone(op.phone);
    setEditWage(op.hourly_wage || '150');
    setEditStatus(op.availability_status);
    setEditEqId(op.assigned_equipment_id || '');
  }

  async function handleSaveEdit(e: React.FormEvent) {
    e.preventDefault();
    if (!editingOp) return;
    try {
      await apiFetch(
        `/operators/${editingOp.id}`,
        {
          method: 'PATCH',
          body: JSON.stringify({
            name: editName,
            phone: editPhone,
            hourly_wage: Number(editWage),
            availability_status: editStatus,
            assigned_equipment_id: editEqId || null,
          }),
        },
        token
      );
      notify('success', `Operator ${editName} updated.`);
      setEditingOp(null);
      onRefresh();
    } catch (err: any) {
      notify('error', err.message);
    }
  }

  async function loadWorkHistory(op: Operator) {
    try {
      const data = await apiFetch<{ operator_id: string; name: string; logs: WorkLogItem[] }>(
        `/operators/${op.id}/work-logs`,
        {},
        token
      );
      setHistoryOp({ id: data.operator_id, name: data.name, logs: data.logs });
    } catch (err: any) {
      notify('error', err.message);
    }
  }

  async function handlePayPending(op: Operator) {
    try {
      const res: any = await apiFetch(`/operators/${op.id}/pay`, { method: 'POST' }, token);
      if (res.paid_count === 0) {
        notify('error', `No pending salary logs for ${op.name}.`);
      } else {
        notify('success', `Paid ₹${res.amount_paid} (${res.paid_count} job logs) to ${op.name}.`);
      }
      onRefresh();
      if (historyOp?.id === op.id) loadWorkHistory(op);
    } catch (err: any) {
      notify('error', err.message);
    }
  }

  async function handleDownloadPayrollCsv() {
    if (!payroll) return;
    try {
      const apiBase = import.meta.env.VITE_API_BASE_URL || 'http://localhost:8000/api/v1';
      const res = await fetch(`${apiBase}/operators/${payroll.operator_id}/payroll/csv`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!res.ok) throw new Error('Failed to export payroll CSV');
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `payroll_${payroll.name.replace(/\s+/g, '_')}.csv`;
      a.click();
      URL.revokeObjectURL(url);
    } catch (err: any) {
      notify('error', err.message);
    }
  }

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <form onSubmit={handleCreate} className="bg-white p-5 rounded-xl border shadow-sm space-y-3 h-fit">
          <h2 className="font-semibold text-slate-800">Add Operator</h2>
          <input placeholder="Full Name" value={name} onChange={(e) => setName(e.target.value)} className="w-full px-3 py-2 border rounded-lg text-sm" required />
          <input placeholder="Phone (10 digits)" value={phone} onChange={(e) => setPhone(e.target.value)} className="w-full px-3 py-2 border rounded-lg text-sm" required />
          <input type="number" step="1" placeholder="Hourly Wage (₹)" value={wage} onChange={(e) => setWage(e.target.value)} className="w-full px-3 py-2 border rounded-lg text-sm" required />
          <select value={assignedEqId} onChange={(e) => setAssignedEqId(e.target.value)} className="w-full px-3 py-2 border rounded-lg text-sm">
            <option value="">No Default Machine</option>
            {equipment.map((eq) => (
              <option key={eq.id} value={eq.id}>{eq.asset_code} — {eq.name}</option>
            ))}
          </select>
          <button type="submit" className="w-full py-2 bg-emerald-600 text-white rounded-lg text-sm font-medium">
            Save Operator
          </button>
        </form>

        <div className="lg:col-span-2 bg-white p-5 rounded-xl border shadow-sm space-y-3">
          <h2 className="font-semibold text-slate-800">Operators Roster &amp; Salary Tracker ({operators.length})</h2>
          <div className="space-y-3">
            {operators.map((op) => {
              const pending = Number(op.salary_pending || 0);
              return (
                <div key={op.id} className="p-4 border rounded-lg space-y-2 text-sm">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="font-semibold text-slate-900">{op.name}</span>
                        <StatusBadge status={op.availability_status} />
                      </div>
                      <p className="text-xs text-slate-500 mt-0.5">
                        Phone: {op.phone} • Wage: ₹{op.hourly_wage || '150'}/hr • Machine: {op.assigned_equipment_label || 'Unassigned'}
                      </p>
                    </div>
                    <div className="text-right text-xs">
                      <p className="text-emerald-700 font-semibold">Paid: ₹{op.salary_paid || '0.00'}</p>
                      <p className="text-amber-700 font-semibold">Pending: ₹{op.salary_pending || '0.00'}</p>
                      <p className="text-slate-500">{op.total_hours || '0'} hrs logged</p>
                    </div>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <button onClick={() => startEdit(op)} className="px-2.5 py-1 bg-slate-100 hover:bg-slate-200 rounded text-xs font-medium">
                      Edit / Assign
                    </button>
                    <button onClick={() => loadWorkHistory(op)} className="px-2.5 py-1 bg-blue-600 hover:bg-blue-700 text-white rounded text-xs font-medium">
                      Work History
                    </button>
                    <button onClick={() => loadPayroll(op)} className="px-2.5 py-1 bg-purple-600 hover:bg-purple-700 text-white rounded text-xs font-medium">
                      Payroll &amp; Skills
                    </button>
                    {pending > 0 && (
                      <button onClick={() => handlePayPending(op)} className="px-2.5 py-1 bg-emerald-600 hover:bg-emerald-700 text-white rounded text-xs font-medium">
                        Mark Pending Paid (₹{pending.toFixed(2)})
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>

      {editingOp && (
        <form onSubmit={handleSaveEdit} className="bg-slate-50 p-5 rounded-xl border border-slate-300 space-y-3">
          <div className="flex justify-between items-center">
            <h3 className="font-semibold text-slate-800">Edit Operator: {editingOp.name}</h3>
            <button type="button" onClick={() => setEditingOp(null)} className="text-xs text-slate-500 underline">Cancel</button>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-sm">
            <input placeholder="Name" value={editName} onChange={(e) => setEditName(e.target.value)} className="px-3 py-2 border rounded-lg bg-white" required />
            <input placeholder="Phone" value={editPhone} onChange={(e) => setEditPhone(e.target.value)} className="px-3 py-2 border rounded-lg bg-white" required />
            <input type="number" step="1" placeholder="Hourly Wage (₹)" value={editWage} onChange={(e) => setEditWage(e.target.value)} className="px-3 py-2 border rounded-lg bg-white" required />
            <select value={editStatus} onChange={(e) => setEditStatus(e.target.value)} className="px-3 py-2 border rounded-lg bg-white">
              <option value="AVAILABLE">AVAILABLE</option>
              <option value="ON_JOB">ON_JOB</option>
              <option value="ON_LEAVE">ON_LEAVE</option>
              <option value="INACTIVE">INACTIVE</option>
            </select>
            <select value={editEqId} onChange={(e) => setEditEqId(e.target.value)} className="px-3 py-2 border rounded-lg bg-white md:col-span-2">
              <option value="">No Assigned Machine</option>
              {equipment.map((eq) => (
                <option key={eq.id} value={eq.id}>{eq.asset_code} — {eq.name}</option>
              ))}
            </select>
          </div>
          <button type="submit" className="px-4 py-2 bg-emerald-600 text-white rounded-lg text-sm font-medium">Save Changes</button>
        </form>
      )}

      {payroll && (
        <div className="bg-white p-5 rounded-xl border border-purple-200 shadow-sm space-y-4">
          <div className="flex flex-wrap justify-between items-center gap-2">
            <div>
              <h3 className="font-semibold text-slate-900">Payroll &amp; Skills: {payroll.name}</h3>
              <p className="text-xs text-slate-500">Phone: {payroll.phone} • Rate: ₹{payroll.hourly_wage}/hr • Hours: {payroll.total_hours}h</p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {([
                ['all', 'All Time'],
                ['week', 'This Week'],
                ['month', 'This Month'],
                ['prev_month', 'Prev Month'],
              ] as const).map(([key, label]) => (
                <button
                  key={key}
                  type="button"
                  onClick={() => handlePeriodChange(key)}
                  className={`px-2.5 py-1 rounded text-xs font-medium ${
                    payrollPeriod === key ? 'bg-purple-600 text-white' : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                  }`}
                >
                  {label}
                </button>
              ))}
              <button onClick={handleDownloadPayrollCsv} className="px-2.5 py-1 bg-emerald-700 text-white rounded text-xs">Download CSV</button>
              <button onClick={() => window.print()} className="px-2.5 py-1 bg-slate-800 text-white rounded text-xs">Print Statement</button>
              <button onClick={() => setPayroll(null)} className="text-xs text-slate-500 underline">Close</button>
            </div>
          </div>

          <div className="grid grid-cols-3 gap-3 text-sm">
            <div className="p-3 bg-slate-50 rounded border"><p className="text-xs text-slate-500">Gross Payable</p><p className="font-bold">₹{payroll.gross_payable}</p></div>
            <div className="p-3 bg-emerald-50 rounded border"><p className="text-xs text-emerald-700">Already Paid</p><p className="font-bold text-emerald-900">₹{payroll.already_paid}</p></div>
            <div className="p-3 bg-amber-50 rounded border"><p className="text-xs text-amber-700">Remaining Salary</p><p className="font-bold text-amber-900">₹{payroll.remaining_salary}</p></div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs font-semibold text-slate-600">Skills:</span>
            {payroll.skills.length === 0 && <span className="text-xs text-slate-400">None yet</span>}
            {payroll.skills.map((s) => (
              <span
                key={s.id}
                className={`px-2 py-0.5 rounded-full text-xs font-medium ${
                  s.verified ? 'bg-emerald-100 text-emerald-800' : 'bg-amber-100 text-amber-800'
                }`}
              >
                {s.equipment_type_name} ({s.verified ? 'Verified' : 'Unverified'})
              </span>
            ))}
            <select value={newSkillTypeId || eqTypes[0]?.id || ''} onChange={(e) => setNewSkillTypeId(e.target.value)} className="px-2 py-1 border rounded text-xs ml-2">
              {eqTypes.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
            </select>
            <label className="flex items-center gap-1 text-xs text-slate-700">
              <input type="checkbox" checked={newSkillVerified} onChange={(e) => setNewSkillVerified(e.target.checked)} />
              Verified
            </label>
            <button onClick={handleAddSkill} className="px-2.5 py-1 bg-slate-800 text-white rounded text-xs">Add Skill</button>
          </div>

          <form onSubmit={handlePartialSalaryPayment} className="p-3 bg-slate-50 border rounded-lg flex flex-wrap items-end gap-2 text-xs">
            <div>
              <label className="block text-slate-600 mb-1">Amount (Max ₹{payroll.remaining_salary})</label>
              <input
                type="number"
                step="0.01"
                min="0.01"
                placeholder="₹ Amount"
                value={payAmount}
                onChange={(e) => setPayAmount(e.target.value)}
                className="px-2.5 py-1.5 border rounded bg-white w-36"
                required
              />
            </div>
            <div>
              <label className="block text-slate-600 mb-1">Method</label>
              <select value={payMethod} onChange={(e) => setPayMethod(e.target.value as 'UPI' | 'CASH' | 'BANK')} className="px-2.5 py-1.5 border rounded bg-white">
                <option value="UPI">UPI</option>
                <option value="CASH">CASH</option>
                <option value="BANK">BANK</option>
              </select>
            </div>
            <div>
              <label className="block text-slate-600 mb-1">Reference (optional)</label>
              <input
                placeholder="UTR / Receipt #"
                value={payRef}
                onChange={(e) => setPayRef(e.target.value)}
                className="px-2.5 py-1.5 border rounded bg-white w-44"
              />
            </div>
            <button type="submit" className="px-3 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded font-medium">
              Record Salary Payment
            </button>
          </form>

          <div>
            <h4 className="text-xs font-semibold uppercase text-slate-500 mb-2">Salary Payment History ({payroll.payments.length})</h4>
            {payroll.payments.length === 0 ? (
              <p className="text-xs text-slate-500">No salary payments recorded yet.</p>
            ) : (
              <div className="space-y-1.5 text-xs">
                {payroll.payments.map((p) => (
                  <div key={p.id} className="p-2 border rounded flex justify-between items-center">
                    <span>{p.payment_method} • {p.reference_number || '-'} • {new Date(p.payment_date).toLocaleDateString()}</span>
                    <span className="font-semibold text-emerald-700">₹{p.amount}</span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {historyOp && (
        <div className="bg-white p-5 rounded-xl border border-blue-200 shadow-sm space-y-3">
          <div className="flex justify-between items-center">
            <h3 className="font-semibold text-slate-900">Work History: {historyOp.name} ({historyOp.logs.length})</h3>
            <button onClick={() => setHistoryOp(null)} className="text-xs text-slate-500 underline">Close</button>
          </div>
          {historyOp.logs.length === 0 ? (
            <p className="text-xs text-slate-500">No completed work logs yet for this operator.</p>
          ) : (
            <div className="space-y-1.5 text-xs">
              {historyOp.logs.map((l) => (
                <div key={l.id} className="p-2.5 border rounded flex justify-between items-center">
                  <span>
                    Job {l.job_id.slice(0, 8)} • {l.hours}h × ₹{l.pay_rate}/hr = <strong>₹{l.amount}</strong>
                    {l.allocated_amount !== undefined && (
                      <span className="text-slate-500 ml-2">
                        (Allocated: ₹{l.allocated_amount} • Remaining: ₹{l.remaining_amount})
                      </span>
                    )}
                  </span>
                  <StatusBadge status={l.payment_status || (l.paid ? 'PAID' : 'OPEN')} />
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
