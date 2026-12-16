import { ChangeEvent, FormEvent, useCallback, useEffect, useMemo, useState } from 'react';
import {
  Activity, AlertCircle, ArrowRight, Bell, BookOpen, Building2, CheckCircle2,
  ChevronRight, ClipboardList, Clock3, Download, FileText, Globe2, LayoutDashboard,
  Landmark, LogOut, Menu, MessageSquareWarning, Plus, RefreshCw, Search, ShieldCheck,
  Sparkles, Upload, X,
} from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import { api, token, wsUrl } from './api';

type User = {
  id: number;
  name: string;
  email: string;
  role: 'citizen' | 'officer' | 'admin' | string;
  department_id: number | null;
};

type Department = {
  id: number;
  name: string;
  jurisdiction: string;
  description: string;
  score: number;
  metrics: {
    response_rate: number;
    timely_rate: number;
    average_days: number;
    rejection_rate: number;
    historical_performance: number;
  };
  data_confidence: string;
  is_synthetic: boolean;
};

type CitizenRequest = {
  id: number;
  reference: string;
  service_type: 'RTI' | 'GRIEVANCE' | string;
  title: string;
  description: string;
  status: string;
  citizen_id: number;
  citizen_name: string;
  department_id: number | null;
  department: string;
  assigned_to: number | null;
  officer: string | null;
  created_at: string;
  deadline: string;
  days_remaining: number;
  overdue: boolean;
};

type Draft = {
  id: number;
  service_type: 'RTI' | 'GRIEVANCE' | string;
  title: string;
  content: string;
  department_id: number | null;
  updated_at: string;
};

type ActivityItem = { status: string; note: string; created_at: string };
type DocumentItem = { id: number; filename: string };
type RequestDetail = CitizenRequest & { activities: ActivityItem[]; documents: DocumentItem[] };
type Officer = { id: number; name: string; email: string; role: string; department_id: number | null };
type Recommendation = { department: string; confidence: number; reason: string; notice: string; alternatives: string[] };
type Analytics = { total: number; pending: number; overdue: number; rti: number; grievances: number };

type Page = 'overview' | 'new' | 'requests' | 'drafts' | 'departments';

const EMPTY_ANALYTICS: Analytics = { total: 0, pending: 0, overdue: 0, rti: 0, grievances: 0 };
const RTI_STATUSES = ['Received', 'Under Review', 'Response Provided', 'Transferred', 'Rejected', 'Partially Answered', 'Appeal Filed', 'Closed'];
const GRIEVANCE_STATUSES = ['Received', 'Assigned', 'In Progress', 'Resolved', 'Rejected', 'Closed'];

function initials(name: string): string {
  return name.split(' ').filter(Boolean).slice(0, 2).map((part) => part[0]?.toUpperCase() ?? '').join('') || 'U';
}

function Status({ value }: { value: string }) {
  const tone = ['Resolved', 'Closed', 'Response Provided'].includes(value)
    ? 'green'
    : ['Rejected', 'Overdue'].includes(value)
      ? 'red'
      : ['Under Review', 'In Progress', 'Assigned', 'Appeal Filed'].includes(value)
        ? 'blue'
        : 'amber';
  return <span className={`status ${tone}`}><i />{value}</span>;
}

function Empty({ text }: { text: string }) {
  return <div className="empty"><ClipboardList size={30} /><p>{text}</p></div>;
}

function Stat({ icon: Icon, label, value, tone }: { icon: LucideIcon; label: string; value: number | string; tone: string }) {
     return (
    <div className="stat-card">
      <div className={`stat-icon ${tone}`}><Icon size={19} /></div>
      <div><small>{label}</small><strong>{value}</strong></div>
    </div>
  );
}

function InfoItem({ number, title, text }: { number: string; title: string; text: string }) {
  return <div className="info-item"><span>{number}</span><div><b>{title}</b><p>{text}</p></div></div>;
}

export default function App() {
  const [user, setUser] = useState<User | null>(null);
  const [page, setPage] = useState<Page>('overview');
  const [requests, setRequests] = useState<CitizenRequest[]>([]);
  const [departments, setDepartments] = useState<Department[]>([]);
  const [analytics, setAnalytics] = useState<Analytics>(EMPTY_ANALYTICS);
  const [drafts, setDrafts] = useState<Draft[]>([]);
  const [officers, setOfficers] = useState<Officer[]>([]);
  const [selected, setSelected] = useState<RequestDetail | null>(null);
  const [toast, setToast] = useState('');
  const [loading, setLoading] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [query, setQuery] = useState('');

  const [login, setLogin] = useState({ email: 'citizen@civilens.demo', password: 'Citizen@123' });
  const [registerMode, setRegisterMode] = useState(false);
  const [registerData, setRegisterData] = useState({ name: '', email: '', password: '' });

  // The citizen explicitly chooses the service. AI suggestions never change this value.
  const [service, setService] = useState<'RTI' | 'GRIEVANCE'>('RTI');
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [language, setLanguage] = useState('English');
  const [departmentId, setDepartmentId] = useState('');
  const [recommendation, setRecommendation] = useState<Recommendation | null>(null);
  const [draftContent, setDraftContent] = useState('');
  const [draftId, setDraftId] = useState<number | null>(null);
  const [aiProvider, setAiProvider] = useState('');
  const [statusValue, setStatusValue] = useState('');
  const [responseNote, setResponseNote] = useState('');
  const [officerId, setOfficerId] = useState('');
  const [detailLoading, setDetailLoading] = useState(false);

  const isGovernment = user?.role === 'admin' || user?.role === 'officer';

  const notify = useCallback((message: string) => {
    setToast(message);
    window.setTimeout(() => setToast(''), 3500);
  }, []);

  const refresh = useCallback(async () => {
    if (!user) return;
    try {
      const [requestData, departmentData, analyticsData] = await Promise.all([
        api('/api/requests'),
        api('/api/departments'),
        api('/api/analytics'),
      ]);
      setRequests(requestData as CitizenRequest[]);
      setDepartments(departmentData as Department[]);
      setAnalytics({ ...EMPTY_ANALYTICS, ...(analyticsData as Partial<Analytics>) });
      if (user.role === 'citizen') {
        const draftData = await api('/api/drafts');
        setDrafts(draftData as Draft[]);
      } else {
        setDrafts([]);
      }
      if (user.role === 'admin') {
        const officerData = await api('/api/officers');
        setOfficers(officerData as Officer[]);
      }
    } catch (error) {
      notify(error instanceof Error ? error.message : 'Could not refresh CiviLens data.');
    }
  }, [user, notify]);

   useEffect(() => {
    const savedToken = token();
    if (!savedToken) return;
    api('/api/auth/me')
      .then((data: User) => setUser(data))
      .catch(() => localStorage.removeItem('civilens_token'));
  }, []);

  useEffect(() => {
    if (!user) return;
    void refresh();
    const intervalId = window.setInterval(() => void refresh(), 15000);
    let socket: WebSocket | undefined;
    try {
      socket = new WebSocket(wsUrl());
      socket.onmessage = () => void refresh();
      socket.onerror = () => socket?.close();
    } catch {
      // Periodic refresh remains available if WebSockets are unavailable.
    }
    return () => {
      window.clearInterval(intervalId);
      socket?.close();
    };
  }, [user, refresh]);

   async function signIn(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setLoading(true);
    try {
      const result = await api('/api/auth/login', { method: 'POST', body: JSON.stringify(login) });
      localStorage.setItem('civilens_token', result.token);
      setUser(result.user as User);
      setPage('overview');
      notify('Welcome to CiviLens.');
    } catch (error) {
      notify(error instanceof Error ? error.message : 'Sign in failed.');
    } finally {
      setLoading(false);
    }
  }

  async function signUp(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setLoading(true);
    try {
      const result = await api('/api/auth/register', { method: 'POST', body: JSON.stringify(registerData) });
      localStorage.setItem('civilens_token', result.token);
      setUser(result.user as User);
      setPage('overview');
      notify('Citizen account created.');
    } catch (error) {
      notify(error instanceof Error ? error.message : 'Registration failed.');
    } finally {
      setLoading(false);
    }
  }

  function logout() {
    localStorage.removeItem('civilens_token');
    setUser(null);
    setRequests([]);
    setDrafts([]);
    setSelected(null);
    setPage('overview');
    setMobileMenuOpen(false);
  }

  async function recommendDepartment() {
    if (!description.trim()) return;
    try {
      const result = await api('/api/ai/recommend', {
        method: 'POST',
        body: JSON.stringify({ description }),
      }) as Recommendation;
      setRecommendation(result);
      const match = departments.find((department) => {
        const suggested = result.department.toLowerCase();
        const name = department.name.toLowerCase();
        return suggested.includes(name) || name.includes(suggested.replace('tamil nadu ', ''));
      });
      if (match) setDepartmentId(String(match.id));
      notify('Department suggestion generated. Please review it.');
    } catch (error) {
      notify(error instanceof Error ? error.message : 'Department recommendation failed.');
    }
  }

  async function generateDraft() {
    if (!description.trim()) return;
    setLoading(true);
    try {
      const result = await api('/api/ai/draft', {
        method: 'POST',
        body: JSON.stringify({ service_type: service, description, language }),
      });
      setDraftContent(result.content ?? '');
      setAiProvider(result.provider ?? '');
      notify('Draft generated. Review and edit it before use.');
    } catch (error) {
      notify(error instanceof Error ? error.message : 'Draft generation failed.');
    } finally {
      setLoading(false);
    }
  }

   async function saveDraft() {
    if (!draftContent.trim()) return;
    try {
      const saved = await api('/api/drafts', {
        method: 'POST',
        body: JSON.stringify({
          service_type: service,
          title: title.trim() || `${service === 'RTI' ? 'RTI application' : 'Grievance'} draft`,
          content: draftContent,
          department_id: departmentId ? Number(departmentId) : null,
        }),
      });
      setDraftId(saved.id);
      notify('Draft saved successfully.');
      await refresh();
    } catch (error) {
      notify(error instanceof Error ? error.message : 'Could not save draft.');
    }
  }

  async function submitRequest() {
    if (!title.trim() || !description.trim()) {
      notify('Enter a title and describe your request before submitting.');
      return;
    }
    setLoading(true);
    try {
      const fullDescription = draftContent.trim()
        ? `${description.trim()}\n\nDraft / details:\n${draftContent.trim()}`
        : description.trim();
      const submitted = await api('/api/requests', {
        method: 'POST',
        body: JSON.stringify({
          service_type: service,
          title: title.trim(),
          description: fullDescription,
          language,
          department_id: departmentId ? Number(departmentId) : null,
        }),
      });
      notify(`Submitted in the simulated workflow: ${submitted.reference}`);
      setPage('requests');
      setTitle('');
      setDescription('');
      setDraftContent('');
      setDraftId(null);
      setRecommendation(null);
      setAiProvider('');
      await refresh();
    } catch (error) {
      notify(error instanceof Error ? error.message : 'Request submission failed.');
    } finally {
      setLoading(false);
    }
  }

  async function openRequest(request: CitizenRequest) {
    setDetailLoading(true);
    setStatusValue(request.status);
    setResponseNote('');
    setOfficerId('');
    try {
      const detail = await api(`/api/requests/${request.id}`) as RequestDetail;
      setSelected(detail);
    } catch (error) {
      notify(error instanceof Error ? error.message : 'Could not open request details.');
    } finally {
      setDetailLoading(false);
    }
  }

   async function updateRequestStatus() {
    if (!selected) return;
    try {
      await api(`/api/requests/${selected.id}/status`, {
        method: 'PATCH',
        body: JSON.stringify({ status: statusValue, note: responseNote }),
      });
      notify('Request status updated. Citizen activity history has been updated.');
      setSelected(null);
      await refresh();
    } catch (error) {
      notify(error instanceof Error ? error.message : 'Could not update request status.');
    }
  }

  async function assignOfficer() {
    if (!selected || !officerId) return;
    try {
      await api(`/api/requests/${selected.id}/assign`, {
        method: 'POST',
        body: JSON.stringify({ officer_id: Number(officerId) }),
      });
      notify('Officer assigned successfully.');
      setSelected(null);
      await refresh();
    } catch (error) {
      notify(error instanceof Error ? error.message : 'Officer assignment failed.');
    }
  }

  async function uploadDocument(request: CitizenRequest, event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    if (!file) return;
    const formData = new FormData();
    formData.append('file', file);
    try {
      await api(`/api/requests/${request.id}/documents`, { method: 'POST', body: formData });
      notify('Document uploaded successfully.');
      await openRequest(request);
    } catch (error) {
      notify(error instanceof Error ? error.message : 'Document upload failed.');
    } finally {
      event.target.value = '';
    }
  }

  async function downloadDocument(document: DocumentItem) {
    try {
      const response = await fetch(`http://localhost:8000/api/documents/${document.id}`, {
        headers: token() ? { Authorization: `Bearer ${token()}` } : {},
      });
      if (!response.ok) throw new Error(`Download failed (${response.status}).`);
      const blob = await response.blob();
      const url = URL.createObjectURL(blob);
      const anchor = window.document.createElement('a');
      anchor.href = url;
      anchor.download = document.filename;
      anchor.click();
      URL.revokeObjectURL(url);
    } catch (error) {
      notify(error instanceof Error ? error.message : 'Could not download document.');
    }
  }

  async function deleteDraft(draftIdToDelete: number) {
    try {
      await api(`/api/drafts/${draftIdToDelete}`, { method: 'DELETE' });
      notify('Draft deleted.');
      await refresh();
    } catch (error) {
      notify(error instanceof Error ? error.message : 'Could not delete draft.');
    }
  }

  function editDraft(draft: Draft) {
    setService(draft.service_type === 'GRIEVANCE' ? 'GRIEVANCE' : 'RTI');
    setTitle(draft.title);
    setDraftContent(draft.content);
    setDraftId(draft.id);
    setDepartmentId(draft.department_id ? String(draft.department_id) : '');
    setDescription('');
    setRecommendation(null);
    setPage('new');
  }

  const filteredRequests = useMemo(() => {
    const normalized = query.trim().toLowerCase();
    if (!normalized) return requests;
    return requests.filter((request) =>
      `${request.reference} ${request.title} ${request.service_type} ${request.status} ${request.department} ${request.citizen_name}`
        .toLowerCase().includes(normalized),
    );
  }, [requests, query]);

  if (!user) {
    return (
      <div className="login-wrap">
        <div className="login-card">
          <div className="brand-mark"><Landmark size={27} /></div>
          <div className="eyebrow">TAMIL NADU · DIGITAL PUBLIC SERVICES</div>
          <h1>Welcome to <span>CiviLens</span></h1>
          <p className="muted">A clearer connection between citizens and government.</p>
          {registerMode ? (
            <form onSubmit={signUp} className="stack">
              <label>Full name<input required value={registerData.name} onChange={(event) => setRegisterData({ ...registerData, name: event.target.value })} placeholder="Your full name" /></label>
              <label>Email address<input required type="email" value={registerData.email} onChange={(event) => setRegisterData({ ...registerData, email: event.target.value })} placeholder="you@example.com" /></label>
              <label>Password<input required minLength={8} type="password" value={registerData.password} onChange={(event) => setRegisterData({ ...registerData, password: event.target.value })} placeholder="At least 8 characters" /></label>
              <button className="primary full" disabled={loading}>{loading ? 'Creating account…' : 'Create citizen account'} <ArrowRight size={17} /></button>
              <button type="button" className="text-btn" onClick={() => setRegisterMode(false)}>Already registered? Sign in</button>
            </form>
          ) : (
            <>
              <form onSubmit={signIn} className="stack">
                <label>Email address<input required type="email" value={login.email} onChange={(event) => setLogin({ ...login, email: event.target.value })} /></label>
                <label>Password<input required type="password" value={login.password} onChange={(event) => setLogin({ ...login, password: event.target.value })} /></label>
                <button className="primary full" disabled={loading}>{loading ? 'Signing in…' : 'Sign in securely'} <ArrowRight size={17} /></button>
              </form>
              <button className="text-btn" onClick={() => setRegisterMode(true)}>New to CiviLens? Create a citizen account</button>
              <div className="demo-box">
                <b>Demo accounts</b>
                <button type="button" onClick={() => setLogin({ email: 'citizen@civilens.demo', password: 'Citizen@123' })}>Citizen · citizen@civilens.demo</button>
                <button type="button" onClick={() => setLogin({ email: 'officer@civilens.demo', password: 'Officer@123' })}>Department Officer · officer@civilens.demo</button>
                <button type="button" onClick={() => setLogin({ email: 'admin@civilens.demo', password: 'Admin@123' })}>Super Admin · admin@civilens.demo</button>
                <small>Passwords: Citizen@123 · Officer@123 · Admin@123</small>
              </div>
            </>
          )}
          <div className="login-foot"><ShieldCheck size={14} /> Secure demo environment · Simulated government workflow</div>
        </div>
        {toast && <div className="toast"><CheckCircle2 size={17} />{toast}</div>}
      </div>
    );
  }

  const navItems = user.role === 'citizen'
    ? [
        { id: 'overview' as Page, label: 'Overview', icon: LayoutDashboard },
        { id: 'new' as Page, label: 'New application', icon: Plus },
        { id: 'requests' as Page, label: 'My requests', icon: FileText, count: requests.length },
        { id: 'drafts' as Page, label: 'Saved drafts', icon: BookOpen, count: drafts.length },
        { id: 'departments' as Page, label: 'Departments', icon: Building2 },
      ]
    : [
        { id: 'overview' as Page, label: 'Dashboard', icon: LayoutDashboard },
        { id: 'requests' as Page, label: 'Request management', icon: ClipboardList, count: requests.length },
        { id: 'departments' as Page, label: 'Departments', icon: Building2 },
      ];

      return (
    <div className="app-shell">
      <aside className={`sidebar ${mobileMenuOpen ? 'show' : ''}`}>
        <div className="side-brand">
          <div className="brand-mark small"><Landmark size={20} /></div>
          <div><b>CiviLens</b><small>PUBLIC SERVICE PORTAL</small></div>
          <button className="icon-btn mobile-close" onClick={() => setMobileMenuOpen(false)} aria-label="Close navigation"><X /></button>
        </div>
        <div className="profile">
          <div className="avatar">{initials(user.name)}</div>
          <div><b>{user.name}</b><small>{user.role === 'admin' ? 'Super Administrator' : user.role === 'officer' ? 'Department Officer' : 'Citizen account'}</small></div>
        </div>
        <div className="nav-label">WORKSPACE</div>
        <nav>
          {navItems.map((item) => {
            const Icon = item.icon;
            return (
              <button key={item.id} className={`nav-item ${page === item.id ? 'active' : ''}`} onClick={() => { setPage(item.id); setMobileMenuOpen(false); }}>
                <Icon size={17} />{item.label}{item.count !== undefined && <span className="nav-count">{item.count}</span>}
              </button>
            );
          })}
        </nav>
        <div className="sidebar-bottom">
          <div className="help-card"><ShieldCheck size={18} /><b>Transparent by design</b><small>Demo records are clearly labelled. CiviLens does not submit requests to government systems.</small></div>
          <button className="nav-item" onClick={logout}><LogOut size={17} />Sign out</button>
        </div>
      </aside>

      <main className="main">
        <header className="topbar">
          <div className="crumb">
            <button className="icon-btn menu-btn" onClick={() => setMobileMenuOpen(true)} aria-label="Open navigation"><Menu size={18} /></button>
            <span>Tamil Nadu</span><ChevronRight size={13} /><b>{navItems.find((item) => item.id === page)?.label ?? 'CiviLens'}</b>
          </div>
          <div className="top-right">
            <span className="environment"><span /> DEMO ENVIRONMENT</span>
            <button className="icon-btn" onClick={() => void refresh()} aria-label="Refresh dashboard"><RefreshCw size={17} /></button>
            <div className="top-avatar">{initials(user.name)}</div>
          </div>
        </header>

 <div className="content">
          {page === 'overview' && (
            <>
              <div className="page-heading">
                <div><div className="eyebrow">{isGovernment ? 'GOVERNMENT WORKSPACE' : 'CITIZEN SERVICE CENTRE'}</div><h1>{isGovernment ? 'Request overview' : `Good day, ${user.name.split(' ')[0]}`}</h1><p>{isGovernment ? 'Monitor incoming requests, workload and service deadlines.' : 'Access public services, prepare applications and follow their progress.'}</p></div>
                {!isGovernment && <button className="primary" onClick={() => setPage('new')}><Plus size={16} /> Start a request</button>}
              </div>
              <div className="stats-grid">
                <Stat icon={ClipboardList} label="Total requests" value={analytics.total} tone="purple" />
                <Stat icon={Clock3} label="Pending requests" value={analytics.pending} tone="amber" />
                <Stat icon={AlertCircle} label="Overdue requests" value={analytics.overdue} tone="red" />
                <Stat icon={CheckCircle2} label="RTI / Grievances" value={`${analytics.rti} / ${analytics.grievances}`} tone="green" />
              </div>
              <div className="section-grid">
                <section className="panel">
                  <div className="panel-head"><div><h2>{isGovernment ? 'Latest incoming requests' : 'Your recent requests'}</h2><p>{isGovernment ? 'Requests visible to your account permissions.' : 'Your submitted RTIs and grievances.'}</p></div><button className="text-btn" onClick={() => setPage('requests')}>View all <ArrowRight size={14} /></button></div>
                  {requests.slice(0, 5).map((request) => (
                    <button className="request-row" key={request.id} onClick={() => void openRequest(request)}>
                      <div className="request-type">{request.service_type === 'RTI' ? <FileText /> : <MessageSquareWarning />}</div>
                      <div className="request-main"><b>{request.title}</b><small>{request.reference} · {request.department}</small></div>
                      <Status value={request.status} /><ChevronRight size={16} />
                    </button>
                  ))}
                  {!requests.length && <Empty text="No requests yet. Submitted requests will appear here." />}
                </section>
                <section className="panel">
                  <div className="panel-head"><div><h2>Quick access</h2><p>Choose the service you need.</p></div><Globe2 size={19} /></div>
                  <div className="path-card" onClick={() => { setService('RTI'); setPage('new'); }} role="button" tabIndex={0}>
                    <div className="path-icon violet"><FileText /></div><div><b>Right to Information (RTI)</b><p>Request access to existing public information and records.</p><small>Prototype target: 30-day response tracking</small></div><ChevronRight />
                  </div>
                  <div className="path-card" onClick={() => { setService('GRIEVANCE'); setPage('new'); }} role="button" tabIndex={0}>
                    <div className="path-icon orange"><MessageSquareWarning /></div><div><b>Grievance / Complaint</b><p>Report a public-service issue and request corrective action.</p><small>Prototype target: 21-day resolution tracking</small></div><ChevronRight />
                  </div>
                  <div className="notice"><AlertCircle size={16} /><span>AI can suggest a department, but you always choose whether to file an RTI or a grievance.</span></div>
                </section>
              </div>
              <section className="panel">
                <div className="panel-head"><div><h2>Department transparency snapshot</h2><p>Illustrative scores calculated from synthetic prototype data.</p></div><button className="text-btn" onClick={() => setPage('departments')}>Explore departments <ArrowRight size={14} /></button></div>
                <div className="dept-mini-grid">
                  {departments.slice(0, 3).map((department) => <div className="dept-mini" key={department.id}><div className="score-ring">{department.score}</div><div><b>{department.name}</b><small>Illustrative score / 100</small></div></div>)}
                </div>
                <div className="synthetic-note">Synthetic demo dataset · Not actual government performance or verified PIO information.</div>
              </section>
            </>
          )}

 {page === 'new' && user.role === 'citizen' && (
            <>
              <div className="page-heading"><div><div className="eyebrow">CITIZEN SERVICES · NEW REQUEST</div><h1>Create an application</h1><p>Select the service yourself. AI suggestions will not change your selection.</p></div></div>
              <div className="form-layout">
                <section className="panel form-panel">
                  <div className="step-label">01 · CHOOSE YOUR SERVICE</div>
                  <div className="service-choices">
                    <button type="button" className={`service-choice ${service === 'RTI' ? 'chosen' : ''}`} onClick={() => { setService('RTI'); setRecommendation(null); }}><FileText size={21} /><b>RTI application</b><small>For existing information, documents, records or data held by a public authority.</small><em>30-day prototype deadline</em></button>
                    <button type="button" className={`service-choice ${service === 'GRIEVANCE' ? 'chosen' : ''}`} onClick={() => { setService('GRIEVANCE'); setRecommendation(null); }}><MessageSquareWarning size={21} /><b>Grievance / Complaint</b><small>For reporting an issue and requesting investigation, action or resolution.</small><em>21-day prototype deadline</em></button>
                  </div>
                  <div className="notice"><AlertCircle size={16} /><span>You selected <b>{service === 'RTI' ? 'RTI' : 'Grievance / Complaint'}</b>. CiviLens will keep this workflow even if AI suggests another route.</span></div>
                  <div className="step-label">02 · DESCRIBE YOUR REQUEST</div>
                  <label>Application title<input value={title} onChange={(event) => setTitle(event.target.value)} placeholder={service === 'RTI' ? 'e.g. Request for road maintenance expenditure details' : 'e.g. Complaint about damaged public road'} /></label>
                  <label>Preferred language<select value={language} onChange={(event) => setLanguage(event.target.value)}><option>English</option><option>Tamil</option><option>Hindi</option><option>Tanglish</option></select></label>
                  <label>{service === 'RTI' ? 'What information do you want to obtain?' : 'Describe the issue and action you are requesting'}<textarea rows={5} value={description} onChange={(event) => setDescription(event.target.value)} placeholder={service === 'RTI' ? 'Mention the records, dates, location and information you are seeking.' : 'Explain what happened, where it happened, when it happened and what action you want the department to take.'} /></label>
                  <div className="inline-actions">
                    <button className="secondary" type="button" onClick={() => void recommendDepartment()} disabled={!description.trim()}><Building2 size={16} /> Recommend department</button>
                    <button className="secondary" type="button" onClick={() => void generateDraft()} disabled={!description.trim() || loading}><Sparkles size={16} /> Generate AI draft</button>
                  </div>
                  {recommendation && (
                    <div className="ai-result"><div className="ai-title"><Sparkles size={17} /> Department suggestion <span>{Math.round(recommendation.confidence * 100)}% confidence</span></div><b>{recommendation.department}</b><p>{recommendation.reason}</p><small>{recommendation.notice}</small><div className="alternatives">Alternative suggestions: {recommendation.alternatives?.join(' · ') || 'None provided'}</div></div>
                  )}
                  <div className="step-label">03 · REVIEW AND ROUTE</div>
                  <label>Department (optional)<select value={departmentId} onChange={(event) => setDepartmentId(event.target.value)}><option value="">Choose department / leave unassigned</option>{departments.map((department) => <option key={department.id} value={department.id}>{department.name}</option>)}</select></label>
                  <label>AI-assisted draft<textarea className="draft-editor" rows={10} value={draftContent} onChange={(event) => setDraftContent(event.target.value)} placeholder="Generate a draft or write your application here. You can edit it before saving or submitting." /></label>
                  {aiProvider && <small className="muted">Draft provider: {aiProvider}. Verify all facts before submission.</small>}
                  <div className="inline-actions">
                    <button className="secondary" type="button" onClick={() => void saveDraft()} disabled={!draftContent.trim()}><FileText size={16} /> Save draft</button>
                    <button className="primary" type="button" onClick={() => void submitRequest()} disabled={!title.trim() || !description.trim() || loading}>{loading ? 'Processing…' : 'Submit demo request'} <ArrowRight size={16} /></button>
                  </div>
                  {draftId !== null && <small className="muted">Previously saved draft ID: {draftId}. Saving again creates a new saved version in this prototype.</small>}
                  <div className="notice"><AlertCircle size={17} /><span>Submission is simulated inside CiviLens. It is not an official government filing. Use the relevant official portal for legally valid submission.</span></div>
                </section>
                <aside className="panel side-info"><h3>Before you submit</h3><InfoItem number="1" title="You are in control" text="Your selected service determines the workflow. AI cannot switch it." /><InfoItem number="2" title="Review the draft" text="Check names, dates, facts and missing details before submitting." /><InfoItem number="3" title="Track your request" text="After demo submission, your reference and timeline appear in My Requests." /><InfoItem number="4" title="Deadlines" text={`The prototype tracks ${service === 'RTI' ? '30 days for RTI' : '21 days for grievances'} from submission.`} /></aside>
              </div>
            </>
          )}

          {page === 'new' && user.role !== 'citizen' && <div className="panel"><Empty text="Request creation is available from citizen accounts. Government users process submitted requests." /></div>}

          {page === 'requests' && (
            <>
              <div className="page-heading"><div><div className="eyebrow">{isGovernment ? 'DEPARTMENT INBOX' : 'YOUR SERVICE HISTORY'}</div><h1>{isGovernment ? 'Request management' : 'My requests'}</h1><p>{isGovernment ? 'Review, assign and process requests available to your role.' : 'View request status, deadlines and government updates.'}</p></div></div>
              <div className="panel">
                <div className="toolbar"><div className="search"><Search size={17} /><input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search reference, title, department or status" /></div><button className="secondary" onClick={() => void refresh()}><RefreshCw size={15} /> Refresh</button></div>
                <div className="table-wrap"><table><thead><tr><th>REFERENCE / SERVICE</th><th>REQUEST</th>{isGovernment && <th>CITIZEN</th>}<th>STATUS</th><th>DEADLINE</th><th /></tr></thead><tbody>
                  {filteredRequests.map((request) => <tr key={request.id}><td><b className="ref">{request.reference}</b><small>{request.service_type}</small></td><td><b>{request.title}</b><small>{request.department}</small></td>{isGovernment && <td>{request.citizen_name}</td>}<td><Status value={request.status} /></td><td><span className={request.overdue ? 'overdue' : 'deadline'}>{request.overdue ? 'Overdue' : `${request.days_remaining} days left`}</span></td><td><button className="text-btn" onClick={() => void openRequest(request)}>Open <ChevronRight size={14} /></button></td></tr>)}
                </tbody></table>{!filteredRequests.length && <Empty text="No matching requests found." />}</div>
              </div>
            </>
          )}

          {page === 'drafts' && user.role === 'citizen' && (
            <>
              <div className="page-heading"><div><div className="eyebrow">WORK IN PROGRESS</div><h1>Saved drafts</h1><p>Continue editing an application before submission.</p></div><button className="primary" onClick={() => setPage('new')}><Plus size={16} /> New application</button></div>
              <div className="panel">{drafts.length ? drafts.map((draft) => <div className="draft-row" key={draft.id}><div className="path-icon violet"><FileText /></div><div className="grow"><b>{draft.title}</b><small>{draft.service_type} · Updated {new Date(draft.updated_at).toLocaleString()}</small></div><button className="secondary" onClick={() => editDraft(draft)}>Edit</button><button className="icon-btn" aria-label="Delete draft" onClick={() => void deleteDraft(draft.id)}><X size={17} /></button></div>) : <Empty text="You have no saved drafts." />}</div>
            </>
          )}

          {page === 'drafts' && user.role !== 'citizen' && <div className="panel"><Empty text="Saved citizen drafts are private and are not visible in the government portal." /></div>}

          {page === 'departments' && (
            <>
              <div className="page-heading"><div><div className="eyebrow">PUBLIC PERFORMANCE INSIGHTS</div><h1>Department directory</h1><p>Explore routing information and illustrative transparency metrics.</p></div></div>
              <div className="notice"><AlertCircle size={17} /><span>All department records and performance metrics shown here are synthetic demo data. They are not verified government departments, PIO listings or actual government performance.</span></div>
              <div className="dept-grid">{departments.map((department) => <div className="panel dept-card" key={department.id}><div className="dept-card-top"><div className="path-icon violet"><Building2 /></div><div className="score-badge">{department.score}<small>/100</small></div></div><h3>{department.name}</h3><p>{department.jurisdiction || 'Tamil Nadu'} · Demo directory entry</p><div className="metric"><span>Response rate</span><b>{department.metrics.response_rate}%</b></div><div className="metric"><span>Timely response rate</span><b>{department.metrics.timely_rate}%</b></div><div className="metric"><span>Average response time</span><b>{department.metrics.average_days} days</b></div><div className="metric"><span>Rejection rate</span><b>{department.metrics.rejection_rate}%</b></div><div className="metric"><span>Historical performance</span><b>{department.metrics.historical_performance}%</b></div><small className="muted">{department.data_confidence}</small></div>)}</div>
              <div className="panel formula"><h3>Transparency score methodology</h3><p>Illustrative weighted score = 25% response rate + 25% timely response rate + 15% speed indicator + 15% (100 − rejection rate) + 20% historical performance. Speed indicator = max(0, 100 − 2 × average response days). These weights are demonstrative and require validation before real-world use.</p></div>
            </>
          )}
        </div>
      </main>

{selected && (
        <div className="modal-backdrop" onClick={() => setSelected(null)}>
          <section className="modal" onClick={(event) => event.stopPropagation()}>
            <div className="modal-head"><div><small className="eyebrow">{selected.reference}</small><h2>{selected.title}</h2></div><button className="icon-btn" onClick={() => setSelected(null)} aria-label="Close request details"><X /></button></div>
            <div className="modal-meta"><Status value={selected.status} /><span>{selected.service_type}</span><span>{selected.department}</span></div>
            <p className="request-description">{selected.description}</p>
            <div className="detail-grid"><div><small>Submitted</small><b>{new Date(selected.created_at).toLocaleString()}</b></div><div><small>Deadline</small><b>{new Date(selected.deadline).toLocaleDateString()} · {selected.overdue ? 'Overdue' : `${selected.days_remaining} days remaining`}</b></div><div><small>Citizen</small><b>{selected.citizen_name}</b></div><div><small>Assigned officer</small><b>{selected.officer || 'Not assigned'}</b></div></div>
            {selected.documents.length > 0 && <><div className="step-label">ATTACHED DOCUMENTS</div>{selected.documents.map((document) => <div className="draft-row" key={document.id}><div className="grow"><b>{document.filename}</b></div><button className="secondary" onClick={() => void downloadDocument(document)}><Download size={14} /> Download</button></div>)}</>}
            {selected.activities.length > 0 && <><div className="step-label">ACTIVITY HISTORY</div>{selected.activities.map((activity, index) => <div className="path-card" key={`${activity.created_at}-${index}`}><div className="path-icon violet"><Activity size={17} /></div><div><b>{activity.status}</b><p>{activity.note || 'Status updated.'}</p><small>{new Date(activity.created_at).toLocaleString()}</small></div></div>)}</>}
            {isGovernment && <>
              <div className="step-label">UPDATE REQUEST</div>
              <label>Status<select value={statusValue} onChange={(event) => setStatusValue(event.target.value)}>{(selected.service_type === 'RTI' ? RTI_STATUSES : GRIEVANCE_STATUSES).map((statusOption) => <option key={statusOption} value={statusOption}>{statusOption}</option>)}</select></label>
              <label>Officer remarks / update<textarea rows={3} value={responseNote} onChange={(event) => setResponseNote(event.target.value)} placeholder="Add an update visible in the citizen activity history." /></label>
              <button className="primary full" onClick={() => void updateRequestStatus()}>Save status update</button>
              {user.role === 'admin' && <><div className="step-label">ASSIGN OFFICER</div><label>Department officer<select value={officerId} onChange={(event) => setOfficerId(event.target.value)}><option value="">Select an officer</option>{officers.filter((officer) => officer.department_id === selected.department_id).map((officer) => <option key={officer.id} value={officer.id}>{officer.name}</option>)}</select></label><button className="secondary full" onClick={() => void assignOfficer()} disabled={!officerId}>Assign to officer</button></>}
            </>}
            {!isGovernment && <label className="upload-label"><Upload size={16} /> Upload acknowledgement / supporting document<input type="file" onChange={(event) => void uploadDocument(selected, event)} /></label>}
          </section>
        </div>
      )}
      {detailLoading && <div className="toast"><RefreshCw size={16} />Loading request details…</div>}
      {toast && <div className="toast"><CheckCircle2 size={17} />{toast}</div>}
    </div>
  );
}