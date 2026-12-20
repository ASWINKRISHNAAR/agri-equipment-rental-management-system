import { useEffect, useState } from 'react';
import { Bell, Copy } from 'lucide-react';
import { apiFetch } from '../services/api';
import { StatusBadge } from '../components/StatusBadge';
import type { NotificationItem } from '../types';

interface Props {
  token: string;
  notify: (type: 'success' | 'error', text: string) => void;
}

export function NotificationsPage({ token, notify }: Props) {
  const [items, setItems] = useState<NotificationItem[]>([]);

  async function load() {
    try {
      const data = await apiFetch<NotificationItem[]>('/notifications', {}, token);
      setItems(data);
    } catch (err: any) {
      notify('error', err.message || 'Failed to load notifications');
    }
  }

  useEffect(() => {
    load();
  }, [token]);

  async function copyText(text: string, label: string) {
    try {
      await navigator.clipboard.writeText(text);
      notify('success', `${label} copied for WhatsApp / SMS.`);
    } catch {
      notify('error', 'Clipboard blocked. Select and copy manually.');
    }
  }

  return (
    <div className="space-y-6">
      <div className="bg-white p-5 rounded-xl border shadow-sm">
        <div className="flex items-center justify-between mb-3">
          <div className="flex items-center gap-2">
            <Bell className="w-5 h-5 text-emerald-600" />
            <h2 className="font-semibold text-slate-800">Hindi &amp; English Farmer Notifications ({items.length})</h2>
          </div>
          <button onClick={load} className="px-3 py-1 bg-slate-100 hover:bg-slate-200 rounded-lg text-xs">
            Refresh
          </button>
        </div>
        <p className="text-xs text-slate-500 mb-4">
          Generated automatically in PostgreSQL when bookings are confirmed, rescheduled, or delayed by breakdowns. Click <strong>Copy Hindi</strong> to paste into WhatsApp/SMS.
        </p>

        {items.length === 0 ? (
          <p className="text-sm text-slate-500">No notifications yet. Create or reschedule a booking, or report a breakdown to generate Hindi messages.</p>
        ) : (
          <div className="space-y-3">
            {items.map((n) => (
              <div key={n.id} className="p-4 border rounded-lg space-y-2 text-sm">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <span className="font-medium text-slate-900">To: {n.recipient_phone}</span>
                    <StatusBadge status={n.status} />
                  </div>
                  <span className="text-xs text-slate-500">{new Date(n.created_at).toLocaleString()}</span>
                </div>
                <div className="p-3 bg-emerald-50 border border-emerald-200 rounded-lg flex items-start justify-between gap-3">
                  <p className="text-emerald-950 font-medium">{n.message_hi}</p>
                  <button
                    onClick={() => copyText(n.message_hi, 'Hindi message')}
                    className="shrink-0 flex items-center gap-1 px-2.5 py-1 bg-emerald-600 hover:bg-emerald-700 text-white rounded text-xs"
                  >
                    <Copy className="w-3 h-3" /> Copy Hindi
                  </button>
                </div>
                <div className="flex items-start justify-between gap-3 text-xs text-slate-600 px-1">
                  <p>{n.message_en}</p>
                  <button
                    onClick={() => copyText(n.message_en, 'English message')}
                    className="shrink-0 underline hover:text-slate-900"
                  >
                    Copy EN
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
