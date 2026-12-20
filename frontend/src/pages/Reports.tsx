import { useEffect, useState } from 'react';
import { apiFetch } from '../services/api';
import { StatusBadge } from '../components/StatusBadge';
import type { OverviewReport } from '../types';

interface PeriodRevenue {
  period: string;
  total_invoiced: string;
  total_collected: string;
  total_expenses: string;
  net_profit: string;
}

export function ReportsPage({ overview, token }: { overview: OverviewReport | null; token?: string }) {
  const [period, setPeriod] = useState<'daily' | 'weekly' | 'monthly'>('monthly');
  const [periodData, setPeriodData] = useState<PeriodRevenue | null>(null);

  useEffect(() => {
    if (!token) return;
    apiFetch<PeriodRevenue>(`/reports/revenue?period=${period}`, {}, token)
      .then(setPeriodData)
      .catch(() => {});
  }, [period, token]);

  async function handleExportCsv() {
    if (!token) return;
    const apiBase = import.meta.env.VITE_API_BASE_URL || 'http://localhost:8000/api/v1';
    const res = await fetch(`${apiBase}/reports/export`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    if (!res.ok) return;
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'dharti_financial_report.csv';
    a.click();
    URL.revokeObjectURL(url);
  }

  if (!overview) return <p className="text-sm text-slate-500">Loading reports...</p>;
  return (
    <div className="space-y-6">
      <div className="bg-white p-5 rounded-xl border shadow-sm space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <h2 className="font-semibold text-slate-800">Revenue &amp; Profit Filter</h2>
            {(['daily', 'weekly', 'monthly'] as const).map((p) => (
              <button
                key={p}
                onClick={() => setPeriod(p)}
                className={`px-3 py-1 rounded-lg text-xs font-medium capitalize ${
                  period === p ? 'bg-emerald-600 text-white' : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                }`}
              >
                {p}
              </button>
            ))}
          </div>
          <button
            onClick={handleExportCsv}
            className="px-3 py-1.5 bg-slate-800 hover:bg-slate-700 text-white rounded-lg text-xs font-medium"
          >
            Export CSV
          </button>
        </div>

        {periodData && (
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 text-sm">
            <div className="p-3 bg-slate-50 rounded border"><p className="text-xs text-slate-500">Invoiced ({period})</p><p className="font-bold">₹{periodData.total_invoiced}</p></div>
            <div className="p-3 bg-emerald-50 rounded border"><p className="text-xs text-emerald-700">Collected</p><p className="font-bold text-emerald-900">₹{periodData.total_collected}</p></div>
            <div className="p-3 bg-red-50 rounded border"><p className="text-xs text-red-700">Expenses</p><p className="font-bold text-red-900">₹{periodData.total_expenses}</p></div>
            <div className="p-3 bg-indigo-50 rounded border"><p className="text-xs text-indigo-700">Net Profit</p><p className="font-bold text-indigo-900">₹{periodData.net_profit}</p></div>
          </div>
        )}
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white p-4 rounded-xl border shadow-sm">
          <p className="text-xs text-slate-500 uppercase font-semibold">Fuel Cost</p>
          <p className="text-xl font-bold text-slate-900 mt-1">₹{overview.total_fuel_cost}</p>
        </div>
        <div className="bg-white p-4 rounded-xl border shadow-sm">
          <p className="text-xs text-slate-500 uppercase font-semibold">Maintenance Cost</p>
          <p className="text-xl font-bold text-slate-900 mt-1">₹{overview.total_maintenance_cost}</p>
        </div>
        <div className="bg-white p-4 rounded-xl border shadow-sm">
          <p className="text-xs text-slate-500 uppercase font-semibold">Operator Payroll</p>
          <p className="text-xl font-bold text-slate-900 mt-1">₹{overview.total_operator_pay}</p>
        </div>
        <div className="bg-white p-4 rounded-xl border shadow-sm">
          <p className="text-xs text-slate-500 uppercase font-semibold">Service Due Soon</p>
          <p className="text-xl font-bold text-red-600 mt-1">{overview.maintenance_due_count}</p>
        </div>
      </div>

      <div className="bg-white p-5 rounded-xl border shadow-sm overflow-x-auto">
        <h2 className="font-semibold text-slate-800 mb-3">Machine Performance &amp; Operating Cost</h2>
        <table className="w-full text-sm text-left">
          <thead className="border-b text-xs uppercase text-slate-500">
            <tr>
              <th className="py-2 pr-4">Asset</th>
              <th className="py-2 pr-4">Status</th>
              <th className="py-2 pr-4">Hours</th>
              <th className="py-2 pr-4">Bookings</th>
              <th className="py-2 pr-4">Fuel</th>
              <th className="py-2 pr-4">Maint.</th>
              <th className="py-2">Total Cost</th>
            </tr>
          </thead>
          <tbody>
            {overview.machine_performance.map((m) => (
              <tr key={m.asset_code} className="border-b last:border-0">
                <td className="py-2 pr-4 font-medium">{m.asset_code} — {m.name}</td>
                <td className="py-2 pr-4"><StatusBadge status={m.status} /></td>
                <td className="py-2 pr-4">{m.hour_meter}h</td>
                <td className="py-2 pr-4">{m.bookings_count}</td>
                <td className="py-2 pr-4">₹{m.fuel_cost}</td>
                <td className="py-2 pr-4">₹{m.maintenance_cost}</td>
                <td className="py-2 font-semibold">₹{m.total_cost}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        <div className="bg-white p-5 rounded-xl border shadow-sm">
          <h2 className="font-semibold text-slate-800 mb-3">Operator Payroll Summary</h2>
          <div className="space-y-2 text-sm">
            {overview.operator_payroll.map((o) => (
              <div key={o.operator} className="flex justify-between p-2 bg-slate-50 rounded border">
                <span>{o.operator} ({o.hours}h)</span>
                <span className="font-semibold">₹{o.payable}</span>
              </div>
            ))}
          </div>
        </div>
        <div className="bg-white p-5 rounded-xl border shadow-sm">
          <h2 className="font-semibold text-slate-800 mb-3">40% Harvester Subsidy Claims</h2>
          <div className="space-y-2 text-sm">
            {overview.subsidy_claims.map((s) => (
              <div key={s.id} className="flex justify-between items-center p-2 bg-slate-50 rounded border">
                <span>{s.claim_percent}% Claim — ₹{s.claim_amount}</span>
                <StatusBadge status={s.status} />
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
