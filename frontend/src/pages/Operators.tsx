import { StatusBadge } from '../components/StatusBadge';
import type { Operator, OverviewReport } from '../types';

interface Props {
  operators: Operator[];
  overview: OverviewReport | null;
}

export function OperatorsPage({ operators, overview }: Props) {
  const payrollMap = new Map(
    (overview?.operator_payroll || []).map((p) => [p.operator, p])
  );

  return (
    <div className="bg-white p-5 rounded-xl border shadow-sm space-y-3">
      <h2 className="font-semibold text-slate-800">Operators Roster & Payable Hours ({operators.length})</h2>
      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
        {operators.map((op) => {
          const pay = payrollMap.get(op.name);
          return (
            <div key={op.id} className="p-4 border rounded-lg flex items-center justify-between text-sm">
              <div>
                <div className="flex items-center gap-2">
                  <span className="font-semibold text-slate-900">{op.name}</span>
                  <StatusBadge status={op.availability_status} />
                </div>
                <p className="text-xs text-slate-500 mt-0.5">Phone: {op.phone}</p>
              </div>
              <div className="text-right">
                <p className="font-semibold text-emerald-700">₹{pay?.payable ?? '0.00'}</p>
                <p className="text-xs text-slate-500">{pay?.hours ?? '0'} hrs logged</p>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
