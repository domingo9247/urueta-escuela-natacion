import { useEffect, useMemo, useState } from "react";
import {
  CalendarDays,
  CreditCard,
  FileSpreadsheet,
  LayoutDashboard,
  LockKeyhole,
  LogOut,
  MessageCircle,
  Pencil,
  Plus,
  RefreshCw,
  Search,
  Send,
  UserRound,
  UsersRound,
  Waves,
  X,
} from "lucide-react";
import poolHero from "./assets/urueta-pool-hero.png";
import trainingDetail from "./assets/urueta-training-detail.png";

const API_BASE = "/api";

const emptyClient = {
  name: "",
  phone: "",
  email: "",
  plan: "Mensual",
  monthly_fee: 650,
};

const emptyPayment = {
  client_id: "",
  amount: "",
  payment_date: new Date().toISOString().slice(0, 10),
  method: "efectivo",
};

const emptyEvent = {
  title: "",
  event_date: new Date().toISOString().slice(0, 10),
  notes: "",
};

function App() {
  const [session, setSession] = useState(() => {
    const stored = sessionStorage.getItem("urueta_session");
    return stored ? JSON.parse(stored) : null;
  });
  const [loginForm, setLoginForm] = useState({
    username: "admin",
    password: "",
  });
  const [loginError, setLoginError] = useState("");
  const [activeView, setActiveView] = useState("dashboard");
  const [dashboard, setDashboard] = useState(null);
  const [payments, setPayments] = useState([]);
  const [events, setEvents] = useState([]);
  const [clientForm, setClientForm] = useState(emptyClient);
  const [editingClientId, setEditingClientId] = useState(null);
  const [paymentForm, setPaymentForm] = useState(emptyPayment);
  const [eventForm, setEventForm] = useState(emptyEvent);
  const [query, setQuery] = useState("");
  const [showPendingOnly, setShowPendingOnly] = useState(false);
  const [notice, setNotice] = useState("");
  const [loading, setLoading] = useState(true);

  const clients = dashboard?.clients ?? [];
  const totals = dashboard?.totals ?? {
    clients: 0,
    paid: 0,
    pending: 0,
    overdue: 0,
    events: 0,
  };
  const nextEvent = events[0];

  const filteredClients = useMemo(() => {
    return clients.filter((client) => {
      const matchesQuery = [client.name, client.phone, client.plan]
        .join(" ")
        .toLowerCase()
        .includes(query.toLowerCase());
      const matchesPending =
        !showPendingOnly || ["por_pagar", "vencido"].includes(client.payment_status);
      return matchesQuery && matchesPending;
    });
  }, [clients, query, showPendingOnly]);

  async function refreshData() {
    setLoading(true);
    const [dashboardResponse, paymentsResponse, eventsResponse] = await Promise.all([
      fetch(`${API_BASE}/dashboard`),
      fetch(`${API_BASE}/payments`),
      fetch(`${API_BASE}/events`),
    ]);
    setDashboard(await dashboardResponse.json());
    setPayments(await paymentsResponse.json());
    setEvents(await eventsResponse.json());
    setLoading(false);
  }

  useEffect(() => {
    if (!session) return;

    refreshData().catch(() => {
      setNotice("No se pudo conectar con Flask en http://localhost:5000");
      setLoading(false);
    });
  }, [session]);

  async function submitLogin(event) {
    event.preventDefault();
    setLoginError("");
    const result = await postJson("/login", loginForm).catch(() => null);
    if (!result?.user) {
      setLoginError("Usuario o contraseña incorrectos");
      return;
    }
    sessionStorage.setItem("urueta_session", JSON.stringify(result.user));
    setSession(result.user);
  }

  function logout() {
    sessionStorage.removeItem("urueta_session");
    setSession(null);
    setDashboard(null);
    setPayments([]);
    setEvents([]);
    setNotice("");
  }

  async function submitClient(event) {
    event.preventDefault();
    if (editingClientId) {
      await putJson(`/clients/${editingClientId}`, clientForm);
      setNotice("Cliente actualizado");
    } else {
      await postJson("/clients", clientForm);
      setNotice("Cliente agregado");
    }
    resetClientForm();
    await refreshData();
  }

  function startEditClient(client) {
    setClientForm({
      name: client.name,
      phone: client.phone,
      email: client.email || "",
      plan: client.plan,
      monthly_fee: client.monthly_fee,
    });
    setEditingClientId(client.id);
    setActiveView("clients");
  }

  function resetClientForm() {
    setClientForm(emptyClient);
    setEditingClientId(null);
  }

  async function submitPayment(event) {
    event.preventDefault();
    await postJson("/payments", paymentForm);
    setPaymentForm(emptyPayment);
    setNotice("Pago registrado");
    await refreshData();
  }

  async function submitEvent(event) {
    event.preventDefault();
    await postJson("/events", eventForm);
    setEventForm(emptyEvent);
    setNotice("Evento creado");
    await refreshData();
  }

  async function importExcel(event) {
    const file = event.target.files?.[0];
    if (!file) return;

    const body = new FormData();
    body.append("file", file);
    const response = await fetch(`${API_BASE}/import-excel`, {
      method: "POST",
      body,
    });
    const result = await response.json();
    setNotice(`Importacion completa: ${result.created ?? 0} clientes`);
    event.target.value = "";
    await refreshData();
  }

  function togglePending() {
    setShowPendingOnly((value) => !value);
    setActiveView("dashboard");
  }

  if (!session) {
    return (
      <LoginScreen
        form={loginForm}
        error={loginError}
        onChange={setLoginForm}
        onSubmit={submitLogin}
      />
    );
  }

  return (
    <main className="app-shell">
      <aside className="sidebar">
        <div className="brand">
          <div className="brand-mark">
            <Waves size={24} />
          </div>
          <div>
            <strong>Urueta</strong>
            <span>Escuela de Natación</span>
          </div>
        </div>

        <nav className="nav">
          <NavButton icon={LayoutDashboard} label="Dashboard" active={activeView === "dashboard"} onClick={() => setActiveView("dashboard")} />
          <NavButton icon={UsersRound} label="Clientes" active={activeView === "clients"} onClick={() => setActiveView("clients")} />
          <NavButton icon={CreditCard} label="Pagos" active={activeView === "payments"} onClick={() => setActiveView("payments")} />
          <NavButton icon={CalendarDays} label="Eventos" active={activeView === "events"} onClick={() => setActiveView("events")} />
          <NavButton icon={FileSpreadsheet} label="Importar" active={activeView === "import"} onClick={() => setActiveView("import")} />
        </nav>

        <div className="sidebar-card" style={{ backgroundImage: `url(${trainingDetail})` }}>
          <span>Operación diaria</span>
          <strong>Pagos, clases y avisos en orden</strong>
        </div>
      </aside>

      <section className="workspace">
        <header className="topbar">
          <div>
            <p className="eyebrow">Administración de escuela de natación</p>
            <h1>Urueta Escuela de Natación</h1>
          </div>
          <div className="topbar-actions">
            <button className={showPendingOnly ? "button warning" : "button secondary"} onClick={togglePending}>
              Ver pendientes
            </button>
            <button className="icon-button" title="Actualizar" onClick={refreshData}>
              <RefreshCw size={18} />
            </button>
            <button className="icon-button" title="Cerrar sesión" onClick={logout}>
              <LogOut size={18} />
            </button>
          </div>
        </header>

        {notice && <div className="notice">{notice}</div>}

        {activeView === "dashboard" && (
          <>
            <section className="dashboard-hero" style={{ backgroundImage: `url(${poolHero})` }}>
              <div className="dashboard-hero-content">
                <p className="eyebrow light">Panel administrativo</p>
                <h2>Control de alumnos, pagos y avisos</h2>
                <p>
                  Vista mensual para seguimiento de corte, fecha limite y clientes pendientes.
                </p>
                <div className="hero-facts">
                  <span>Corte dia 1</span>
                  <span>Pago dia 15</span>
                  <span>{nextEvent ? `Proximo evento: ${nextEvent.title}` : "Agenda sin eventos proximos"}</span>
                </div>
              </div>
            </section>

            <section className="metrics-grid">
              <Metric label="Clientes activos" value={totals.clients} />
              <Metric label="Pagados" value={totals.paid} tone="good" />
              <Metric label="Por pagar" value={totals.pending} tone="calm" />
              <Metric label="Vencidos" value={totals.overdue} tone="danger" />
              <Metric label="Eventos del mes" value={totals.events} />
            </section>

            <section className="toolbar">
              <div className="search-field">
                <Search size={18} />
                <input
                  value={query}
                  onChange={(event) => setQuery(event.target.value)}
                  placeholder="Buscar cliente, telefono o plan"
                />
              </div>
              <span className="rule-pill">Corte dia 1</span>
              <span className="rule-pill">Pago dia 15</span>
            </section>

            <ClientTable clients={filteredClients} loading={loading} whatsapp />
          </>
        )}

        {activeView === "clients" && (
          <section className="split-layout">
            <Panel title={editingClientId ? "Editar cliente" : "Nuevo cliente"} icon={UserRound}>
              <form className="form" onSubmit={submitClient}>
                <input required placeholder="Nombre" value={clientForm.name} onChange={update(setClientForm, "name")} />
                <input required placeholder="Telefono" value={clientForm.phone} onChange={update(setClientForm, "phone")} />
                <input placeholder="Email" value={clientForm.email} onChange={update(setClientForm, "email")} />
                <input required placeholder="Plan" value={clientForm.plan} onChange={update(setClientForm, "plan")} />
                <input required type="number" min="0" placeholder="Mensualidad" value={clientForm.monthly_fee} onChange={update(setClientForm, "monthly_fee")} />
                <div className="form-actions">
                  <button className="button primary" type="submit">
                    {editingClientId ? <Pencil size={18} /> : <Plus size={18} />}
                    {editingClientId ? "Guardar cambios" : "Agregar"}
                  </button>
                  {editingClientId && (
                    <button className="button secondary" type="button" onClick={resetClientForm}>
                      <X size={18} /> Cancelar
                    </button>
                  )}
                </div>
              </form>
            </Panel>
            <ClientTable clients={clients} compact onEdit={startEditClient} />
          </section>
        )}

        {activeView === "payments" && (
          <section className="split-layout">
            <Panel title="Registrar pago" icon={CreditCard}>
              <form className="form" onSubmit={submitPayment}>
                <select required value={paymentForm.client_id} onChange={update(setPaymentForm, "client_id")}>
                  <option value="">Cliente</option>
                  {clients.map((client) => (
                    <option key={client.id} value={client.id}>{client.name}</option>
                  ))}
                </select>
                <input required type="number" min="0" placeholder="Monto" value={paymentForm.amount} onChange={update(setPaymentForm, "amount")} />
                <input required type="date" value={paymentForm.payment_date} onChange={update(setPaymentForm, "payment_date")} />
                <select value={paymentForm.method} onChange={update(setPaymentForm, "method")}>
                  <option value="efectivo">Efectivo</option>
                  <option value="transferencia">Transferencia</option>
                  <option value="tarjeta">Tarjeta</option>
                </select>
                <button className="button primary" type="submit"><Plus size={18} /> Guardar</button>
              </form>
            </Panel>
            <Panel title="Ultimos pagos" icon={CreditCard} wide>
              <SimpleList
                items={payments}
                empty="Sin pagos registrados"
                render={(payment) => (
                  <>
                    <strong>{payment.client_name}</strong>
                    <span>${money(payment.amount)} - {payment.payment_date} - {payment.method}</span>
                  </>
                )}
              />
            </Panel>
          </section>
        )}

        {activeView === "events" && (
          <section className="split-layout">
            <Panel title="Nuevo evento" icon={CalendarDays}>
              <form className="form" onSubmit={submitEvent}>
                <input required placeholder="Titulo" value={eventForm.title} onChange={update(setEventForm, "title")} />
                <input required type="date" value={eventForm.event_date} onChange={update(setEventForm, "event_date")} />
                <textarea placeholder="Notas" value={eventForm.notes} onChange={update(setEventForm, "notes")} />
                <button className="button primary" type="submit"><Plus size={18} /> Crear</button>
              </form>
            </Panel>
            <Panel title="Agenda" icon={CalendarDays} wide>
              <SimpleList
                items={events}
                empty="Sin eventos"
                render={(poolEvent) => (
                  <div className="list-item-content">
                    <div>
                      <strong>{poolEvent.title}</strong>
                      <span>{poolEvent.event_date} - {poolEvent.notes || "Sin notas"}</span>
                    </div>
                    <a
                      className="icon-button whatsapp"
                      href={eventWhatsappUrl(poolEvent)}
                      target="_blank"
                      rel="noreferrer"
                      title="Enviar aviso por WhatsApp"
                    >
                      <Send size={18} />
                    </a>
                  </div>
                )}
              />
            </Panel>
          </section>
        )}

        {activeView === "import" && (
          <Panel title="Importar Excel" icon={FileSpreadsheet}>
            <div className="import-box">
              <FileSpreadsheet size={38} />
              <label className="button primary">
                Seleccionar .xlsx
                <input type="file" accept=".xlsx" onChange={importExcel} />
              </label>
              <p>Columnas sugeridas: nombre, telefono, email, plan, mensualidad.</p>
            </div>
          </Panel>
        )}
      </section>
    </main>
  );
}

function LoginScreen({ form, error, onChange, onSubmit }) {
  return (
    <main className="login-shell">
      <section className="login-visual" style={{ backgroundImage: `url(${poolHero})` }}>
        <div className="login-brand">
          <div className="login-mark">
            <Waves size={30} />
          </div>
          <div>
            <strong>Urueta</strong>
            <span>Escuela de Natación</span>
          </div>
        </div>
      </section>

      <section className="login-panel">
        <form className="login-card" onSubmit={onSubmit}>
          <LockKeyhole size={26} />
          <div>
            <p className="eyebrow">Acceso administrativo</p>
            <h1>Iniciar sesión</h1>
          </div>
          <input
            required
            autoComplete="username"
            placeholder="Usuario"
            value={form.username}
            onChange={(event) => onChange((current) => ({ ...current, username: event.target.value }))}
          />
          <input
            required
            autoComplete="current-password"
            placeholder="Contraseña"
            type="password"
            value={form.password}
            onChange={(event) => onChange((current) => ({ ...current, password: event.target.value }))}
          />
          {error && <div className="login-error">{error}</div>}
          <button className="button primary" type="submit">Entrar</button>
          <p className="login-hint">Demo: admin / urueta2026</p>
        </form>
      </section>
    </main>
  );
}

function NavButton({ icon: Icon, label, active, onClick }) {
  return (
    <button className={active ? "nav-button active" : "nav-button"} onClick={onClick}>
      <Icon size={18} />
      {label}
    </button>
  );
}

function Metric({ label, value, tone = "" }) {
  return (
    <div className={`metric ${tone}`}>
      <span>{label}</span>
      <strong>{value}</strong>
    </div>
  );
}

function Panel({ title, icon: Icon, children, wide = false }) {
  return (
    <section className={wide ? "panel wide" : "panel"}>
      <header className="panel-header">
        <Icon size={18} />
        <h2>{title}</h2>
      </header>
      {children}
    </section>
  );
}

function ClientTable({ clients, loading, compact = false, whatsapp = false, onEdit }) {
  const showWhatsapp = whatsapp && !compact;
  const showActions = Boolean(onEdit);

  return (
    <section className={compact ? "table-wrap compact" : "table-wrap"}>
      <table>
        <thead>
          <tr>
            <th>Cliente</th>
            <th>Plan</th>
            <th>Mensualidad</th>
            <th>Estado</th>
            {!compact && <th>Ultimo pago</th>}
            {!compact && <th>Telefono</th>}
            {showWhatsapp && <th>WhatsApp</th>}
            {showActions && <th>Editar</th>}
          </tr>
        </thead>
        <tbody>
          {loading && (
            <tr>
              <td colSpan={clientTableColumns(compact, showWhatsapp, showActions)}>Cargando clientes...</td>
            </tr>
          )}
          {!loading && clients.length === 0 && (
            <tr>
              <td colSpan={clientTableColumns(compact, showWhatsapp, showActions)}>No hay clientes para mostrar.</td>
            </tr>
          )}
          {!loading && clients.map((client) => (
            <tr key={client.id}>
              <td>
                <strong>{client.name}</strong>
                <span>{client.email || "Sin email"}</span>
              </td>
              <td>{client.plan}</td>
              <td>${money(client.monthly_fee)}</td>
              <td><StatusBadge status={client.payment_status} label={client.payment_status_label} /></td>
              {!compact && <td>{client.last_payment_date || "Sin pago del mes"}</td>}
              {!compact && <td>{client.phone}</td>}
              {showWhatsapp && (
                <td>
                  {client.payment_status === "pagado" ? (
                    <span className="muted">Al corriente</span>
                  ) : (
                    <a
                      className="icon-button whatsapp"
                      href={pendingWhatsappUrl(client)}
                      target="_blank"
                      rel="noreferrer"
                      title="Enviar aviso de pago por WhatsApp"
                    >
                      <MessageCircle size={18} />
                    </a>
                  )}
                </td>
              )}
              {showActions && (
                <td>
                  <button className="icon-button" type="button" title="Editar cliente" onClick={() => onEdit(client)}>
                    <Pencil size={18} />
                  </button>
                </td>
              )}
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  );
}

function StatusBadge({ status, label }) {
  return <span className={`status ${status}`}>{label}</span>;
}

function SimpleList({ items, render, empty }) {
  if (!items.length) return <p className="empty">{empty}</p>;
  return (
    <div className="simple-list">
      {items.map((item) => (
        <div className="list-item" key={item.id}>{render(item)}</div>
      ))}
    </div>
  );
}

function update(setter, field) {
  return (event) => setter((form) => ({ ...form, [field]: event.target.value }));
}

async function postJson(path, payload) {
  const response = await fetch(`${API_BASE}${path}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  if (!response.ok) {
    throw new Error("No se pudo guardar");
  }
  return response.json();
}

async function putJson(path, payload) {
  const response = await fetch(`${API_BASE}${path}`, {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  if (!response.ok) {
    throw new Error("No se pudo guardar");
  }
  return response.json();
}

function money(value) {
  return Number(value || 0).toLocaleString("es-MX", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}

function pendingWhatsappUrl(client) {
  const message = [
    `Hola ${client.name}, buen dia.`,
    `Te recordamos que tu mensualidad de Urueta Escuela de Natación por el plan ${client.plan} esta ${client.payment_status === "vencido" ? "vencida" : "pendiente"}.`,
    `Monto: $${money(client.monthly_fee)}.`,
    "El corte es el dia 1 y la fecha limite de pago es el dia 15.",
    "Gracias.",
  ].join("\n");

  return `https://wa.me/${formatWhatsappPhone(client.phone)}?text=${encodeURIComponent(message)}`;
}

function eventWhatsappUrl(poolEvent) {
  const message = [
    "Hola, tenemos un aviso de Urueta Escuela de Natación.",
    `Evento: ${poolEvent.title}.`,
    `Fecha: ${poolEvent.event_date}.`,
    poolEvent.notes ? `Notas: ${poolEvent.notes}.` : "",
  ].filter(Boolean).join("\n");

  return `https://wa.me/?text=${encodeURIComponent(message)}`;
}

function formatWhatsappPhone(phone) {
  const digits = String(phone || "").replace(/\D/g, "");
  if (digits.length === 10) return `52${digits}`;
  return digits;
}

function clientTableColumns(compact, showWhatsapp, showActions) {
  let columns = compact ? 4 : 6;
  if (showWhatsapp) columns += 1;
  if (showActions) columns += 1;
  return columns;
}

export default App;
