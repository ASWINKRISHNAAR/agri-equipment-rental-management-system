import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  BarChart3,
  Bell,
  Calendar,
  CheckCircle2,
  CreditCard,
  Fuel,
  Globe,
  Hammer,
  IndianRupee,
  LogOut,
  PhoneCall,
  RefreshCw,
  Tractor,
  UserCheck,
  Users,
  Wrench,
} from 'lucide-react';
import { apiFetch, ApiError } from './services/api';
import { StatusBadge } from './components/StatusBadge';
import { EnquiriesPage } from './pages/Enquiries';
import { FuelLogsPage } from './pages/FuelLogs';
import { MaintenancePage } from './pages/Maintenance';
import { NotificationsPage } from './pages/Notifications';
import { OperatorsPage } from './pages/Operators';
import { RatesPage } from './pages/Rates';
import { ReportsPage } from './pages/Reports';
import { ToolRentalsPage } from './pages/ToolRentals';
import type {
  AuthUser,
  Booking,
  Enquiry,
  Equipment,
  EquipmentType,
  Farmer,
  Invoice,
  Job,
  MaintenanceRecord,
  Operator,
  OverviewReport,
  SparePart,
  Village,
} from './types';

type Tab = 'dashboard' | 'farmers' | 'enquiries' | 'bookings' | 'operators' | 'operator' | 'billing' | 'tools' | 'maintenance' | 'fuel' | 'rates' | 'alerts' | 'reports';
type Language = 'en' | 'hi';


export function App() {
  const [user, setUser] = useState<AuthUser | null>(() => {
    const saved = localStorage.getItem('dharti_auth');
    return saved ? JSON.parse(saved) : null;
  });
  const [phone, setPhone] = useState('9826000001');
  const [password, setPassword] = useState('dharti123');
  const [loginError, setLoginError] = useState('');
  const [selectedLoginRole, setSelectedLoginRole] = useState<AuthUser['role']>('manager');

  const [tab, setTab] = useState<Tab>('dashboard');
  const [loading, setLoading] = useState(false);
  const [lastUpdated, setLastUpdated] = useState<string>('');
  const [banner, setBanner] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const [language, setLanguage] = useState<Language>(() => {
    const saved = localStorage.getItem('dharti_language');
    return saved === 'hi' ? 'hi' : 'en';
  });

  const [overview, setOverview] = useState<OverviewReport | null>(null);
  const [villages, setVillages] = useState<Village[]>([]);
  const [farmers, setFarmers] = useState<Farmer[]>([]);
  const [enquiries, setEnquiries] = useState<Enquiry[]>([]);
  const [eqTypes, setEqTypes] = useState<EquipmentType[]>([]);
  const [equipment, setEquipment] = useState<Equipment[]>([]);
  const [operators, setOperators] = useState<Operator[]>([]);
  const [bookings, setBookings] = useState<Booking[]>([]);
  const [jobs, setJobs] = useState<Job[]>([]);
  const [invoices, setInvoices] = useState<Invoice[]>([]);
  const [maintRecords, setMaintRecords] = useState<MaintenanceRecord[]>([]);
  const [spareParts, setSpareParts] = useState<SparePart[]>([]);

  const [farmerName, setFarmerName] = useState('');
  const [farmerPhone, setFarmerPhone] = useState('');
  const [farmerVillage, setFarmerVillage] = useState('');
  const [fieldLabel, setFieldLabel] = useState('Main Plot');
  const [fieldAcres, setFieldAcres] = useState('3.5');
  const [farmerSearch, setFarmerSearch] = useState('');

  const [bkFarmer, setBkFarmer] = useState('');
  const [bkField, setBkField] = useState('');
  const [bkType, setBkType] = useState('');
  const [bkEquip, setBkEquip] = useState('');
  const [bkOp, setBkOp] = useState('');
  const [bkStart, setBkStart] = useState(() => new Date(Date.now() + 3600000).toISOString().slice(0, 16));
  const [bkEnd, setBkEnd] = useState(() => new Date(Date.now() + 10800000).toISOString().slice(0, 16));

  const token = user?.access_token;
  const notify = (type: 'success' | 'error', text: string) => setBanner({ type, text });

  const copy = {
    en: {
      portal: 'Authorized staff & operator portal',
      username: 'Username',
      password: 'Password',
      signIn: 'Sign In',
      logout: 'Logout',
      updated: 'Updated',
      dashboard: 'Dashboard',
      farmers: 'Farmers',
      enquiries: 'Enquiries',
      bookings: 'Bookings',
      operators: 'Operators',
      operator: 'Job Monitor',
      billing: 'Billing',
      tools: 'Small Tools',
      maintenance: 'Maintenance',
      fuel: 'Fuel & Expenses',
      rates: 'Rates & Fleet',
      alerts: 'Hindi Alerts',
      reports: 'Reports',
    },
    hi: {
      portal: 'अधिकृत स्टाफ और ऑपरेटर पोर्टल',
      username: 'यूज़रनेम',
      password: 'पासवर्ड',
      signIn: 'साइन इन',
      logout: 'लॉगआउट',
      updated: 'अपडेट',
      dashboard: 'डैशबोर्ड',
      farmers: 'किसान',
      enquiries: 'पुछताछ',
      bookings: 'बुकिंग',
      operators: 'ऑपरेटर',
      operator: 'काम मॉनिटर',
      billing: 'बिलिंग',
      tools: 'छोटे उपकरण',
      maintenance: 'रखरखाव',
      fuel: 'ईंधन और खर्च',
      rates: 'दाम और बेड़ा',
      alerts: 'हिंदी सूचनाएं',
      reports: 'रिपोर्ट',
    },
  }[language];

  function changeLanguage(nextLanguage: Language) {
    setLanguage(nextLanguage);
    localStorage.setItem('dharti_language', nextLanguage);
  }


  useEffect(() => {
    document.documentElement.lang = language === 'hi' ? 'hi' : 'en';
    document.title = language === 'hi'
      ? 'धरती एग्री रेंटल्स | कृषि उपकरण और खेत संचालन'
      : 'Dharti Agri Rentals | Equipment & Farm Operations';

    const phrases: Record<string, string> = {
      'Dharti Agri Rentals': 'धरती एग्री रेंटल्स',
      'Indore Farm Equipment Operations': 'इंदौर कृषि उपकरण संचालन',
      'Username': 'यूज़रनेम',
      'Password': 'पासवर्ड',
      'Sign In': 'साइन इन',
      'Logout': 'लॉगआउट',
      'Authorized staff & operator portal': 'अधिकृत स्टाफ और ऑपरेटर पोर्टल',
      'Dashboard': 'डैशबोर्ड',
      'Farmers': 'किसान',
      'Enquiries': 'पुछताछ',
      'Bookings': 'बुकिंग',
      'Operators': 'ऑपरेटर',
      'Job Monitor': 'काम मॉनिटर',
      'Billing': 'बिलिंग',
      'Small Tools': 'छोटे उपकरण',
      'Maintenance': 'रखरखाव',
      'Fuel & Expenses': 'ईंधन और खर्च',
      'Rates & Fleet': 'दाम और बेड़ा',
      'Hindi Alerts': 'हिंदी सूचनाएं',
      'Reports': 'रिपोर्ट',
      'Updated': 'अपडेट',
      'Owner': 'मालिक',
      'Manager': 'मैनेजर',
      'Operator': 'ऑपरेटर',
      'Finance': 'वित्त',
      'Register Farmer & Field': 'किसान और खेत पंजीकरण',
      'Farmer Name': 'किसान का नाम',
      'Phone': 'फोन',
      'Field Label': 'खेत का नाम',
      'Area (Acres)': 'क्षेत्र (एकड़)',
      'Save Farmer': 'किसान सेव करें',
      'Registered Farmers': 'पंजीकृत किसान',
      'Search name/phone...': 'नाम/फोन खोजें...',
      'New Booking (Conflict-Safe)': 'नई बुकिंग (समय-सुरक्षित)',
      'Create Booking': 'बुकिंग बनाएं',
      'Schedule & Queue': 'अनुसूची और कतार',
      'Reschedule': 'रीशेड्यूल',
      'Operator Job Execution & Disputes': 'ऑपरेटर काम और विवाद',
      'Start Job': 'काम शुरू करें',
      'Complete & Confirm': 'पूरा करें और पुष्टि करें',
      'Log Dispute': 'विवाद दर्ज करें',
      'Completed Jobs Ready for Invoicing': 'इनवॉइस के लिए तैयार पूरा काम',
      'Generate Invoice': 'इनवॉइस बनाएं',
      'Invoices & Payments': 'इनवॉइस और भुगतान',
      'View / Print PDF': 'देखें / PDF प्रिंट',
      'Record Payment': 'भुगतान दर्ज करें',
      'Capture Enquiry': 'पुछताछ दर्ज करें',
      'Phone Call': 'फोन कॉल',
      'Missed Call': 'मिस्ड कॉल',
      'WhatsApp Voice/Text': 'व्हाट्सएप आवाज/मैसेज',
      'Walk-in': 'सीधे आए किसान',
      'Notes (crop, urgency, etc.)': 'नोट्स (फसल, जरूरत आदि)',
      'Save Enquiry': 'पुछताछ सेव करें',
      'No enquiries recorded yet.': 'अभी कोई पुछताछ दर्ज नहीं है।',
      'Convert to Booking': 'बुकिंग में बदलें',
      'Mark Lost': 'खोई हुई मार्क करें',
      'Requested:': 'अनुरोधित:',
      'Operators Roster & Payable Hours': 'ऑपरेटर सूची और देय घंटे',
      'Loading reports...': 'रिपोर्ट लोड हो रही है...',
      'Fuel Cost': 'ईंधन लागत',
      'Maintenance Cost': 'रखरखाव लागत',
      'Operator Payroll': 'ऑपरेटर वेतन',
      'Service Due Soon': 'जल्द सेवा देय',
      'Machine Performance & Operating Cost': 'मशीन प्रदर्शन और संचालन लागत',
      'Asset': 'संपत्ति',
      'Status': 'स्थिति',
      'Hours': 'घंटे',
      'Fuel': 'ईंधन',
      'Maint.': 'रख.',
      'Total Cost': 'कुल लागत',
      'Operator Payroll Summary': 'ऑपरेटर वेतन सारांश',
      '40% Harvester Subsidy Claims': '40% हार्वेस्टर सब्सिडी दावा',
      'Hindi & English Farmer Notifications': 'किसान हिंदी और अंग्रेजी सूचनाएं',
      'Refresh': 'रीफ्रेश',
      'Copy Hindi': 'हिंदी कॉपी करें',
      'Copy EN': 'EN कॉपी करें',
      'Dismiss': 'बंद करें',
      'Total Revenue': 'कुल राजस्व',
      'Outstanding Dues': 'बकाया राशि',
      'Fleet Availability': 'बेड़ा उपलब्धता',
      'Pending Enquiries': 'लंबित पुछताछ',
      'Collected:': 'संग्रह:',
      'Running Cost:': 'चालन लागत:',
      'Active Bookings:': 'सक्रिय बुकिंग:',
      'Service Due:': 'सेवा देय:',
      'Available': 'उपलब्ध',
      'Available for operation': 'संचालन के लिए उपलब्ध',
      'Current operation work': 'वर्तमान संचालन कार्य',
    };

    const originalText = new WeakMap<Text, string>();
    const originalAttributes = new WeakMap<Element, Map<string, string>>();

    function translateTextNode(node: Text) {
      const original = originalText.get(node) ?? node.textContent ?? '';
      if (!originalText.has(node)) originalText.set(node, original);

      if (language === 'en') {
        if (node.textContent !== original) node.textContent = original;
        return;
      }

      let translated = phrases[original] ?? original;
      if (translated === original) {
        const entries = Object.entries(phrases).sort((a, b) => b[0].length - a[0].length);
        for (const [english, hindi] of entries) {
          translated = translated.split(english).join(hindi);
        }
      }
      if (node.textContent !== translated) node.textContent = translated;
    }

    function translateAttributes(element: Element) {
      let originals = originalAttributes.get(element);
      if (!originals) {
        originals = new Map();
        originalAttributes.set(element, originals);
      }
      for (const attribute of ['placeholder', 'title', 'aria-label']) {
        const current = element.getAttribute(attribute);
        if (!current) continue;
        const original = originals.get(attribute) ?? current;
        if (!originals.has(attribute)) originals.set(attribute, original);
        const translated = language === 'hi' ? (phrases[original] ?? original) : original;
        if (current !== translated) element.setAttribute(attribute, translated);
      }
    }

    function translateRoot(root: Node = document.body) {
      if (root instanceof Element) translateAttributes(root);
      const walker = document.createTreeWalker(root, NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT);
      let current: Node | null = walker.currentNode;
      while (current) {
        if (current instanceof Text) translateTextNode(current);
        else if (current instanceof Element) translateAttributes(current);
        current = walker.nextNode();
      }
    }

    translateRoot();
    const observer = new MutationObserver((mutations) => {
      for (const mutation of mutations) {
        if (mutation.type === 'childList') {
          mutation.addedNodes.forEach((node) => translateRoot(node));
        } else if (mutation.type === 'characterData' && mutation.target instanceof Text) {
          translateTextNode(mutation.target);
        } else if (mutation.type === 'attributes' && mutation.target instanceof Element) {
          translateAttributes(mutation.target);
        }
      }
    });
    observer.observe(document.body, { subtree: true, childList: true, characterData: true, attributes: true });
    return () => observer.disconnect();
  }, [language]);

  async function loadAll() {
    if (!token) return;
    setLoading(true);
    try {
      const [ov, vil, frm, enq, eqt, eq, ops, bks, jbs, invs, mnt, prt] = await Promise.all([
        apiFetch<OverviewReport>('/reports/overview', {}, token),
        apiFetch<Village[]>('/villages', {}, token),
        apiFetch<Farmer[]>('/farmers', {}, token),
        apiFetch<Enquiry[]>('/enquiries', {}, token),
        apiFetch<EquipmentType[]>('/equipment-types', {}, token),
        apiFetch<Equipment[]>('/equipment', {}, token),
        apiFetch<Operator[]>('/operators', {}, token),
        apiFetch<Booking[]>('/bookings', {}, token),
        apiFetch<Job[]>('/jobs', {}, token),
        apiFetch<Invoice[]>('/invoices', {}, token),
        apiFetch<MaintenanceRecord[]>('/maintenance', {}, token),
        apiFetch<SparePart[]>('/spare-parts', {}, token),
      ]);
      setOverview(ov);
      setVillages(vil);
      setFarmers(frm);
      setEnquiries(enq);
      setEqTypes(eqt);
      setEquipment(eq);
      setOperators(ops);
      setBookings(bks);
      setJobs(jbs);
      setInvoices(invs);
      setMaintRecords(mnt);
      setSpareParts(prt);
      if (vil.length && !farmerVillage) setFarmerVillage(vil[0].id);
      if (frm.length && !bkFarmer) {
        setBkFarmer(frm[0].id);
        if (frm[0].fields.length) setBkField(frm[0].fields[0].id);
      }
      if (eqt.length && !bkType) setBkType(eqt[0].id);
      if (eq.length && !bkEquip) setBkEquip(eq[0].id);
      if (ops.length && !bkOp) setBkOp(ops[0].id);
      setLastUpdated(new Date().toLocaleTimeString());
    } catch (err: any) {
      notify('error', err.message || 'Failed to load data');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    if (token) {
      loadAll();
      const timer = setInterval(loadAll, 20000);
      return () => clearInterval(timer);
    }
  }, [token]);

  useEffect(() => {
    if (!user) return;
    if (user.role === 'operator') setTab('operator');
    else if (user.role === 'finance') setTab('billing');
    else setTab('dashboard');
  }, [user?.role]);

  async function handleLogin(e: React.FormEvent) {
    e.preventDefault();
    setLoginError('');
    try {
      const data = await apiFetch<AuthUser>('/auth/login', {
        method: 'POST',
        body: JSON.stringify({ phone, password }),
      });
      localStorage.setItem('dharti_auth', JSON.stringify(data));
      setUser(data);
    } catch (err: any) {
      setLoginError(err.message || 'Login failed');
    }
  }

  function selectLoginRole(role: AuthUser['role'], demoPhone: string) {
    setSelectedLoginRole(role);
    setPhone(demoPhone);
    setPassword('dharti123');
    setLoginError('');
  }

  function handleLogout() {
    localStorage.removeItem('dharti_auth');
    setUser(null);
  }

  async function handleCreateFarmer(e: React.FormEvent) {
    e.preventDefault();
    try {
      const created = await apiFetch<Farmer>(
        '/farmers',
        {
          method: 'POST',
          body: JSON.stringify({ name: farmerName, phone: farmerPhone, village_id: farmerVillage, preferred_language: 'hi' }),
        },
        token
      );
      await apiFetch(
        `/farmers/${created.id}/fields`,
        { method: 'POST', body: JSON.stringify({ label: fieldLabel, area_acres: Number(fieldAcres), original_unit: 'acre' }) },
        token
      );
      setFarmerName('');
      setFarmerPhone('');
      notify('success', `Farmer ${created.name} & field (${fieldAcres} acres) saved.`);
      loadAll();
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
            farmer_id: bkFarmer,
            field_id: bkField,
            equipment_type_id: bkType,
            equipment_id: bkEquip || null,
            operator_id: bkOp || null,
            start_at: new Date(bkStart).toISOString(),
            end_at: new Date(bkEnd).toISOString(),
            travel_buffer_minutes: 30,
          }),
        },
        token
      );
      notify('success', `Booking confirmed! Queue #${bk.queue_position ?? 1} (${bk.status}).`);
      loadAll();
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
      loadAll();
    } catch (err: any) {
      notify('error', err.message);
    }
  }

  async function handleStartJob(bookingId: string) {
    const meter = window.prompt('Enter start hour meter reading:', '1200');
    if (!meter) return;
    try {
      await apiFetch(`/jobs/${bookingId}/start`, { method: 'POST', body: JSON.stringify({ start_meter: Number(meter) }) }, token);
      notify('success', 'Job started.');
      loadAll();
    } catch (err: any) {
      notify('error', err.message);
    }
  }

  async function handleCompleteJob(bookingId: string) {
    const endMeter = window.prompt('Enter end hour meter reading:', '1203.5');
    const acres = window.prompt('Enter measured area (acres):', '3.5');
    if (!endMeter || !acres) return;
    try {
      await apiFetch(
        `/jobs/${bookingId}/complete`,
        { method: 'POST', body: JSON.stringify({ end_meter: Number(endMeter), measured_area_acres: Number(acres) }) },
        token
      );
      await apiFetch(`/jobs/${bookingId}/confirmation`, { method: 'POST', body: JSON.stringify({ note: 'Confirmed by farmer on field' }) }, token);
      notify('success', 'Job completed & farmer confirmed.');
      loadAll();
    } catch (err: any) {
      notify('error', err.message);
    }
  }

  async function handleDisputeJob(bookingId: string) {
    const area = window.prompt('Farmer claimed area (acres):', '4.0');
    const reason = window.prompt('Dispute reason:', 'Black soil boundary measurement difference');
    if (!area || !reason) return;
    try {
      await apiFetch(
        `/jobs/${bookingId}/dispute`,
        { method: 'POST', body: JSON.stringify({ disputed_area_acres: Number(area), reason }) },
        token
      );
      notify('success', 'Dispute logged while preserving operator measurement.');
      loadAll();
    } catch (err: any) {
      notify('error', err.message);
    }
  }

  async function handleGenerateInvoice(jobId: string) {
    try {
      const inv = await apiFetch<Invoice>(`/invoices/from-job/${jobId}`, { method: 'POST' }, token);
      notify('success', `Invoice ${inv.invoice_number} generated for ₹${inv.total_amount}.`);
      loadAll();
    } catch (err: any) {
      notify('error', err.message);
    }
  }

  async function handlePrintReceipt(invoiceId: string) {
    // Open window synchronously during click gesture so browser popup blocker does not block it
    const win = window.open('', '_blank');
    if (!win) {
      notify('error', 'Popup blocked. Please allow popups for localhost:5173.');
      return;
    }
    win.document.write('<p style="font-family:sans-serif;padding:24px;">Loading invoice receipt...</p>');
    try {
      const apiBase = import.meta.env.VITE_API_BASE_URL || 'http://localhost:8000/api/v1';
      const res = await fetch(`${apiBase}/invoices/${invoiceId}/receipt`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!res.ok) {
        const errText = await res.text();
        throw new Error(`Failed to load receipt (${res.status}): ${errText}`);
      }
      const html = await res.text();
      win.document.open();
      win.document.write(html);
      win.document.close();
      win.focus();
      setTimeout(() => win.print(), 300);
    } catch (err: any) {
      win.close();
      notify('error', err.message || 'Could not generate printable PDF receipt.');
    }
  }

  async function handlePayInvoice(invoiceId: string, balance: number) {
    const amt = window.prompt(`Enter payment amount (Balance ₹${balance}):`, String(balance));
    if (!amt) return;
    try {
      await apiFetch(
        `/invoices/${invoiceId}/payments`,
        {
          method: 'POST',
          body: JSON.stringify({
            amount: Number(amt),
            method: 'UPI',
            reference: `UPI-${Date.now()}`,
            idempotency_key: `pay-${invoiceId}-${Date.now()}`,
          }),
        },
        token
      );
      notify('success', `Payment of ₹${amt} recorded.`);
      loadAll();
    } catch (err: any) {
      notify('error', err.message);
    }
  }

  if (!user) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#082f35] p-4">
        <div className="w-full max-w-[450px] bg-white rounded-2xl shadow-2xl px-8 py-8">
          <div className="flex justify-end mb-3">
            <div className="inline-flex items-center gap-1 rounded-lg border border-slate-200 p-1" aria-label="Language">
              <Globe className="w-4 h-4 ml-1 text-slate-500" />
              <button type="button" onClick={() => changeLanguage('en')} className={`px-2 py-1 rounded-md text-xs font-semibold ${language === 'en' ? 'bg-emerald-700 text-white' : 'text-slate-600'}`}>EN</button>
              <button type="button" onClick={() => changeLanguage('hi')} className={`px-2 py-1 rounded-md text-xs font-semibold ${language === 'hi' ? 'bg-emerald-700 text-white' : 'text-slate-600'}`}>हिं</button>
            </div>
          </div>
          <div className="flex items-center gap-3 mb-8">
            <div className="w-16 h-16 flex items-center justify-center bg-emerald-100 text-emerald-700 rounded-xl">
              <Tractor className="w-8 h-8" />
            </div>
            <div>
              <h1 className="text-[22px] font-bold leading-tight text-slate-900">Dharti Agri Rentals</h1>
              <p className="mt-1 text-[15px] text-slate-500">Indore Farm Equipment Operations</p>
            </div>
          </div>
          {loginError && <div className="mb-4 p-3 rounded-lg bg-red-50 text-red-700 text-sm border border-red-200">{loginError}</div>}
          <div className="grid grid-cols-2 gap-2 mb-5">
            {([
              ['owner', '9826000005', 'Owner', 'मालिक', Users],
              ['manager', '9826000001', 'Manager', 'मैनेजर', Tractor],
              ['operator', '9826000002', 'Operator', 'ऑपरेटर', CheckCircle2],
              ['finance', '9826000003', 'Finance', 'वित्त', CreditCard],
            ] as const).map(([role, demoPhone, labelEn, labelHi, Icon]) => (
              <button
                key={role}
                type="button"
                onClick={() => selectLoginRole(role, demoPhone)}
                className={`flex items-center gap-2 rounded-xl border p-3 text-left transition ${
                  selectedLoginRole === role
                    ? 'border-emerald-600 bg-emerald-50 text-emerald-800 ring-1 ring-emerald-600'
                    : 'border-slate-200 text-slate-700 hover:border-emerald-300'
                }`}
              >
                <Icon className="w-5 h-5 shrink-0" />
                <span>
                  <span className="block text-sm font-semibold">{language === 'hi' ? labelHi : labelEn}</span>
                  <span className="block text-[11px] text-slate-500">{demoPhone}</span>
                </span>
              </button>
            ))}
          </div>
          <form onSubmit={handleLogin} className="space-y-5">
            <div>
              <label className="block text-sm font-medium text-slate-800 mb-2">{copy.username}</label>
              <input type="text" value={phone} onChange={(e) => setPhone(e.target.value)} className="w-full h-12 px-4 border border-slate-300 rounded-xl text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-600" required />
            </div>
            <div>
              <label className="block text-sm font-medium text-slate-800 mb-2">{copy.password}</label>
              <input type="password" value={password} onChange={(e) => setPassword(e.target.value)} className="w-full h-12 px-4 border border-slate-300 rounded-xl text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-600" required />
            </div>
            <button type="submit" className="w-full h-12 mt-1 bg-[#087b78] hover:bg-[#076c69] text-white font-semibold rounded-lg">{copy.signIn}</button>
          </form>
          <div className="mt-8 pt-5 border-t border-slate-300 flex items-center justify-between text-xs text-slate-500">
            <span>{copy.portal}</span>
            <span>Indore Hub</span>
          </div>
        </div>
      </div>
    );
  }

  const filteredFarmers = farmers.filter(
    (f) => f.name.toLowerCase().includes(farmerSearch.toLowerCase()) || f.phone.includes(farmerSearch)
  );

  const navItems: Array<readonly [Tab, string, typeof Tractor]> = [
    ['dashboard', copy.dashboard, Tractor],
    ['farmers', copy.farmers, Users],
    ['enquiries', copy.enquiries, PhoneCall],
    ['bookings', copy.bookings, Calendar],
    ['operators', copy.operators, UserCheck],
    ['operator', copy.operator, CheckCircle2],
    ['billing', copy.billing, CreditCard],
    ['tools', copy.tools, Hammer],
    ['maintenance', copy.maintenance, Wrench],
    ['fuel', copy.fuel, Fuel],
    ['rates', copy.rates, IndianRupee],
    ['alerts', copy.alerts, Bell],
    ['reports', copy.reports, BarChart3],
  ];

  const roleTabs: Record<AuthUser['role'], Tab[]> = {
    owner: ['dashboard', 'farmers', 'enquiries', 'bookings', 'operators', 'operator', 'billing', 'tools', 'maintenance', 'fuel', 'rates', 'alerts', 'reports'],
    manager: ['dashboard', 'farmers', 'enquiries', 'bookings', 'operators', 'operator', 'billing', 'tools', 'maintenance', 'fuel', 'rates', 'alerts', 'reports'],
    finance: ['dashboard', 'billing', 'alerts', 'reports'],
    operator: ['dashboard', 'operator', 'alerts'],
  };
  const visibleNavItems = navItems.filter(([id]) => roleTabs[user.role].includes(id));

  return (
    <div className="min-h-screen flex flex-col">
      <header className="bg-emerald-900 text-white px-6 py-3 flex items-center justify-between shadow">
        <div className="flex items-center gap-3">
          <Tractor className="w-6 h-6 text-emerald-300" />
          <span className="font-bold text-lg">Dharti Agri Rentals</span>
          <span className="text-xs bg-emerald-800 px-2 py-0.5 rounded-full uppercase">{user.role}</span>
        </div>
        <div className="flex items-center gap-4 text-sm">
          <div className="inline-flex items-center gap-1 rounded-lg border border-emerald-700 p-1" aria-label="Language">
            <Globe className="w-3.5 h-3.5 ml-1 text-emerald-200" />
            <button type="button" onClick={() => changeLanguage('en')} className={`px-2 py-1 rounded-md text-xs font-semibold ${language === 'en' ? 'bg-white text-emerald-900' : 'text-emerald-100'}`}>EN</button>
            <button type="button" onClick={() => changeLanguage('hi')} className={`px-2 py-1 rounded-md text-xs font-semibold ${language === 'hi' ? 'bg-white text-emerald-900' : 'text-emerald-100'}`}>हिं</button>
          </div>
          <span className="text-emerald-200 hidden sm:inline">{copy.updated}: {lastUpdated || '—'}</span>
          <button onClick={loadAll} className="p-1.5 hover:bg-emerald-800 rounded-lg" title="Refresh">
            <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
          </button>
          <span>{user.user_name}</span>
          <button onClick={handleLogout} className="flex items-center gap-1 bg-emerald-800 hover:bg-emerald-700 px-3 py-1.5 rounded-lg">
            <LogOut className="w-4 h-4" /> {copy.logout}
          </button>
        </div>
      </header>

      <nav className="bg-white border-b px-6 flex gap-1 overflow-x-auto">
        {visibleNavItems.map(([id, label, Icon]) => (
          <button
            key={id}
            onClick={() => setTab(id)}
            className={`flex items-center gap-1.5 px-3.5 py-3 text-sm font-medium border-b-2 whitespace-nowrap ${
              tab === id ? 'border-emerald-600 text-emerald-700' : 'border-transparent text-slate-600 hover:text-slate-900'
            }`}
          >
            <Icon className="w-4 h-4" />
            {label}
          </button>
        ))}
      </nav>

      <main className="flex-1 max-w-7xl w-full mx-auto p-6 space-y-6">
        {banner && (
          <div className={`p-4 rounded-xl border flex items-center justify-between ${banner.type === 'success' ? 'bg-emerald-50 border-emerald-200 text-emerald-800' : 'bg-red-50 border-red-200 text-red-800'}`}>
            <div className="flex items-center gap-2 text-sm font-medium">
              {banner.type === 'error' && <AlertTriangle className="w-4 h-4 shrink-0" />}
              <span>{banner.text}</span>
            </div>
            <button onClick={() => setBanner(null)} className="text-xs underline ml-4">Dismiss</button>
          </div>
        )}

        {tab === 'dashboard' && overview && (
          <div className="space-y-6">
            <div className="flex items-end justify-between gap-4">
              <div>
                <p className="text-xs font-semibold uppercase tracking-wide text-emerald-700">
                  {language === 'hi' ? `${user.role} पोर्टल` : `${user.role} portal`}
                </p>
                <h1 className="mt-1 text-2xl font-bold text-slate-900">
                  {language === 'hi'
                    ? user.role === 'operator'
                      ? 'आज का ऑपरेटर कार्य'
                      : user.role === 'finance'
                        ? 'वित्त और संग्रह अवलोकन'
                        : 'कृषि संचालन अवलोकन'
                    : user.role === 'operator'
                      ? "Today's Operator Work"
                      : user.role === 'finance'
                        ? 'Finance & Collections Overview'
                        : 'Farm Operations Overview'}
                </h1>
              </div>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              <div className="bg-white p-5 rounded-xl border shadow-sm">
                <p className="text-xs text-slate-500 uppercase font-semibold">
                  {user.role === 'operator' ? (language === 'hi' ? 'सक्रिय बुकिंग' : 'Active Bookings') : (language === 'hi' ? 'कुल राजस्व' : 'Total Revenue')}
                </p>
                {user.role === 'operator' ? (
                  <p className="text-2xl font-bold text-slate-900 mt-1">{overview.active_bookings}</p>
                ) : (
                <p className="text-2xl font-bold text-slate-900 mt-1">₹{overview.total_revenue}</p>
                )}
                <p className="text-xs text-emerald-600 mt-1">
                  {user.role === 'operator'
                    ? (language === 'hi' ? 'आज का संचालन कार्य' : 'Current operation work')
                    : `${language === 'hi' ? 'संग्रह' : 'Collected'}: ₹${overview.total_collected}`}
                </p>
              </div>
              <div className="bg-white p-5 rounded-xl border shadow-sm">
                <p className="text-xs text-slate-500 uppercase font-semibold">
                  {user.role === 'operator' ? (language === 'hi' ? 'उपलब्ध बेड़ा' : 'Fleet Availability') : (language === 'hi' ? 'बकाया राशि' : 'Outstanding Dues')}
                </p>
                {user.role === 'operator'
                  ? <p className="text-2xl font-bold text-slate-900 mt-1">{overview.available_equipment} / {overview.total_equipment}</p>
                  : <p className="text-2xl font-bold text-amber-600 mt-1">₹{overview.outstanding_dues}</p>}
                <p className="text-xs text-slate-500 mt-1">
                  {user.role === 'operator'
                    ? (language === 'hi' ? 'ऑपरेशन के लिए उपलब्ध' : 'Available for operation')
                    : `${language === 'hi' ? 'चालन लागत' : 'Running Cost'}: ₹${overview.total_running_cost}`}
                </p>
              </div>
              <div className="bg-white p-5 rounded-xl border shadow-sm">
                <p className="text-xs text-slate-500 uppercase font-semibold">
                  {user.role === 'operator' ? (language === 'hi' ? 'लंबित पुछताछ' : 'Pending Enquiries') : (language === 'hi' ? 'बेड़े की उपलब्धता' : 'Fleet Availability')}
                </p>
                <p className="text-2xl font-bold text-slate-900 mt-1">
                  {user.role === 'operator' ? overview.pending_enquiries : `${overview.available_equipment} / ${overview.total_equipment}`}
                </p>
                <p className="text-xs text-slate-500 mt-1">
                  {user.role === 'operator'
                    ? (language === 'hi' ? 'नई बुकिंग पुछताछ' : 'New booking enquiries')
                    : `${language === 'hi' ? 'सक्रिय बुकिंग' : 'Active Bookings'}: ${overview.active_bookings}`}
                </p>
              </div>
              <div className="bg-white p-5 rounded-xl border shadow-sm">
                <p className="text-xs text-slate-500 uppercase font-semibold">
                  {language === 'hi' ? 'सेवा देय' : 'Service Due'}
                </p>
                <p className="text-2xl font-bold text-slate-900 mt-1">{overview.maintenance_due_count}</p>
                <p className="text-xs text-red-600 mt-1">
                  {language === 'hi' ? 'रखरखाव कार्य लंबित' : 'Maintenance work pending'}
                </p>
              </div>
            </div>
          </div>
        )}

        {tab === 'farmers' && (
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
            <form onSubmit={handleCreateFarmer} className="bg-white p-5 rounded-xl border shadow-sm space-y-3 h-fit">
              <h2 className="font-semibold text-slate-800">Register Farmer & Field</h2>
              <input placeholder="Farmer Name" value={farmerName} onChange={(e) => setFarmerName(e.target.value)} className="w-full px-3 py-2 border rounded-lg text-sm" required />
              <input placeholder="Phone" value={farmerPhone} onChange={(e) => setFarmerPhone(e.target.value)} className="w-full px-3 py-2 border rounded-lg text-sm" required />
              <select value={farmerVillage} onChange={(e) => setFarmerVillage(e.target.value)} className="w-full px-3 py-2 border rounded-lg text-sm">
                {villages.map((v) => <option key={v.id} value={v.id}>{v.name} ({v.travel_minutes_from_hub}m buffer)</option>)}
              </select>
              <div className="grid grid-cols-2 gap-2">
                <input placeholder="Field Label" value={fieldLabel} onChange={(e) => setFieldLabel(e.target.value)} className="px-3 py-2 border rounded-lg text-sm" required />
                <input type="number" step="0.1" placeholder="Area (Acres)" value={fieldAcres} onChange={(e) => setFieldAcres(e.target.value)} className="px-3 py-2 border rounded-lg text-sm" required />
              </div>
              <button type="submit" className="w-full py-2 bg-emerald-600 text-white rounded-lg text-sm font-medium">Save Farmer</button>
            </form>
            <div className="lg:col-span-2 bg-white p-5 rounded-xl border shadow-sm space-y-3">
              <div className="flex justify-between items-center gap-2">
                <h2 className="font-semibold text-slate-800">Registered Farmers ({filteredFarmers.length})</h2>
                <input placeholder="Search name/phone..." value={farmerSearch} onChange={(e) => setFarmerSearch(e.target.value)} className="px-3 py-1.5 border rounded-lg text-sm" />
              </div>
              <div className="space-y-2">
                {filteredFarmers.map((f) => (
                  <div key={f.id} className="p-3 border rounded-lg text-sm">
                    <p className="font-medium">{f.name} <span className="text-slate-500">({f.phone})</span></p>
                    <p className="text-xs text-slate-500">Fields: {f.fields.map((fl) => `${fl.label} (${fl.area_acres} ac)`).join(', ') || 'None'}</p>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}

        {tab === 'enquiries' && token && (
          <EnquiriesPage token={token} enquiries={enquiries} farmers={farmers} eqTypes={eqTypes} onRefresh={loadAll} notify={notify} />
        )}

        {tab === 'bookings' && (
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
            <form onSubmit={handleCreateBooking} className="bg-white p-5 rounded-xl border shadow-sm space-y-3 h-fit">
              <h2 className="font-semibold text-slate-800">New Booking (Conflict-Safe)</h2>
              <select value={bkFarmer} onChange={(e) => { setBkFarmer(e.target.value); const f = farmers.find((x) => x.id === e.target.value); if (f?.fields.length) setBkField(f.fields[0].id); }} className="w-full px-3 py-2 border rounded-lg text-sm">
                {farmers.map((f) => <option key={f.id} value={f.id}>{f.name}</option>)}
              </select>
              <select value={bkField} onChange={(e) => setBkField(e.target.value)} className="w-full px-3 py-2 border rounded-lg text-sm">
                {(farmers.find((f) => f.id === bkFarmer)?.fields || []).map((fl) => <option key={fl.id} value={fl.id}>{fl.label} ({fl.area_acres} ac)</option>)}
              </select>
              <select value={bkType} onChange={(e) => setBkType(e.target.value)} className="w-full px-3 py-2 border rounded-lg text-sm">
                {eqTypes.map((t) => <option key={t.id} value={t.id}>{t.name} (₹{t.default_rate}/{t.billing_basis})</option>)}
              </select>
              <select value={bkEquip} onChange={(e) => setBkEquip(e.target.value)} className="w-full px-3 py-2 border rounded-lg text-sm">
                {equipment.map((eq) => <option key={eq.id} value={eq.id}>{eq.asset_code} - {eq.name} [{eq.status}]</option>)}
              </select>
              <select value={bkOp} onChange={(e) => setBkOp(e.target.value)} className="w-full px-3 py-2 border rounded-lg text-sm">
                {operators.map((op) => <option key={op.id} value={op.id}>{op.name}</option>)}
              </select>
              <input type="datetime-local" value={bkStart} onChange={(e) => setBkStart(e.target.value)} className="w-full px-3 py-2 border rounded-lg text-sm" required />
              <input type="datetime-local" value={bkEnd} onChange={(e) => setBkEnd(e.target.value)} className="w-full px-3 py-2 border rounded-lg text-sm" required />
              <button type="submit" className="w-full py-2 bg-emerald-600 text-white rounded-lg text-sm font-medium">Create Booking</button>
            </form>
            <div className="lg:col-span-2 bg-white p-5 rounded-xl border shadow-sm space-y-2">
              <h2 className="font-semibold text-slate-800 mb-3">Schedule & Queue ({bookings.length})</h2>
              {bookings.map((b) => (
                <div key={b.id} className="p-3 border rounded-lg flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-sm">
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="font-medium">Queue #{b.queue_position ?? '-'}</span>
                      <StatusBadge status={b.status} />
                      {b.group_booking_code && <span className="text-xs bg-purple-100 text-purple-800 px-2 py-0.5 rounded">{b.group_booking_code}</span>}
                    </div>
                    <p className="text-xs text-slate-500">{new Date(b.start_at).toLocaleString()} → {new Date(b.end_at).toLocaleString()} • Buffer: {b.travel_buffer_minutes}m</p>
                  </div>
                  {['CONFIRMED', 'ASSIGNED', 'RESCHEDULED'].includes(b.status) && (
                    <button onClick={() => handleReschedule(b.id)} className="px-2.5 py-1 bg-slate-100 hover:bg-slate-200 rounded text-xs">Reschedule</button>
                  )}
                </div>
              ))}
            </div>
          </div>
        )}

        {tab === 'operator' && (
          <div className="bg-white p-5 rounded-xl border shadow-sm space-y-3">
            <h2 className="font-semibold text-slate-800">Operator Job Execution & Disputes</h2>
            {bookings.map((b) => (
              <div key={b.id} className="p-3 border rounded-lg flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-sm">
                <div>
                  <div className="flex items-center gap-2">
                    <span className="font-medium">Booking {b.id.slice(0, 8)}</span>
                    <StatusBadge status={b.status} />
                  </div>
                  <p className="text-xs text-slate-500">{new Date(b.start_at).toLocaleString()}</p>
                </div>
                <div className="flex gap-2">
                  {b.status === 'ASSIGNED' && <button onClick={() => handleStartJob(b.id)} className="px-3 py-1.5 bg-blue-600 text-white rounded-lg text-xs">Start Job</button>}
                  {b.status === 'IN_PROGRESS' && <button onClick={() => handleCompleteJob(b.id)} className="px-3 py-1.5 bg-emerald-600 text-white rounded-lg text-xs">Complete & Confirm</button>}
                  {b.status === 'COMPLETED' && <button onClick={() => handleDisputeJob(b.id)} className="px-3 py-1.5 bg-amber-600 text-white rounded-lg text-xs">Log Dispute</button>}
                </div>
              </div>
            ))}
          </div>
        )}

        {tab === 'billing' && (
          <div className="space-y-6">
            <div className="bg-white p-5 rounded-xl border shadow-sm space-y-3">
              <h2 className="font-semibold text-slate-800">Completed Jobs Ready for Invoicing</h2>
              {jobs.filter((j) => j.actual_end).map((j) => (
                <div key={j.id} className="p-3 border rounded-lg flex items-center justify-between text-sm">
                  <div>
                    <span>Job {j.id.slice(0, 8)} • Meter: {j.start_meter} → {j.end_meter} • Area: {j.measured_area_acres} ac</span>
                    {j.dispute_status && <span className="ml-2 text-xs text-red-600 font-semibold">(Disputed: {j.disputed_area_acres} ac — {j.dispute_reason})</span>}
                  </div>
                  <button onClick={() => handleGenerateInvoice(j.id)} className="px-3 py-1.5 bg-emerald-600 text-white rounded-lg text-xs">Generate Invoice</button>
                </div>
              ))}
            </div>
            <div className="bg-white p-5 rounded-xl border shadow-sm space-y-3">
              <h2 className="font-semibold text-slate-800">Invoices & Payments</h2>
              {invoices.map((inv) => {
                const balance = Number(inv.total_amount) - Number(inv.paid_amount);
                return (
                  <div key={inv.id} className="p-3 border rounded-lg flex items-center justify-between text-sm">
                    <div>
                      <div className="flex items-center gap-2"><span className="font-medium">{inv.invoice_number}</span><StatusBadge status={inv.status} /></div>
                      <p className="text-xs text-slate-500">Total: ₹{inv.total_amount} | Paid: ₹{inv.paid_amount} | Balance: ₹{balance.toFixed(2)}</p>
                    </div>
                    <div className="flex gap-2">
                      <button onClick={() => handlePrintReceipt(inv.id)} className="px-3 py-1.5 bg-slate-800 hover:bg-slate-700 text-white rounded-lg text-xs">View / Print PDF</button>
                      {balance > 0 && (
                        <button onClick={() => handlePayInvoice(inv.id, balance)} className="px-3 py-1.5 bg-amber-600 text-white rounded-lg text-xs">Record Payment</button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {tab === 'operators' && <OperatorsPage operators={operators} overview={overview} />}

        {tab === 'tools' && token && (
          <ToolRentalsPage token={token} equipment={equipment} farmers={farmers} onRefresh={loadAll} notify={notify} />
        )}

        {tab === 'fuel' && token && (
          <FuelLogsPage token={token} equipment={equipment} onRefresh={loadAll} notify={notify} />
        )}

        {tab === 'maintenance' && token && (
          <MaintenancePage token={token} equipment={equipment} records={maintRecords} parts={spareParts} onRefresh={loadAll} notify={notify} />
        )}

        {tab === 'rates' && token && (
          <RatesPage token={token} eqTypes={eqTypes} onRefresh={loadAll} notify={notify} />
        )}

        {tab === 'alerts' && token && (
          <NotificationsPage token={token} notify={notify} />
        )}

        {tab === 'reports' && <ReportsPage overview={overview} />}
      </main>

    </div>
  );
}

export default App;
