import React, { useCallback, useEffect, useState } from 'react';
import Icon from '../../components/AppIcon';
import { money } from './useMachineManagement';

function currentMonth() {
  const parts = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Mexico_City', year: 'numeric', month: '2-digit' }).formatToParts(new Date());
  return `${parts.find((p) => p.type === 'year').value}-${parts.find((p) => p.type === 'month').value}`;
}

function shiftMonth(month, delta) {
  const [y, m] = month.split('-').map(Number);
  const d = new Date(Date.UTC(y, m - 1 + delta, 1));
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
}

const MONTH_LABEL = new Intl.DateTimeFormat('es-MX', { month: 'long', year: 'numeric', timeZone: 'UTC' });

// Piloto EVA: cuánto se vende por mostrador (el anfitrión desde su cuenta) y cuánto por clientes con app.
export default function ChannelSplit({ request, machines = [] }) {
  const [month, setMonth] = useState(currentMonth), [data, setData] = useState(null), [error, setError] = useState('');
  const load = useCallback(async () => {
    try { setData(await request(`/api/alerts/channels?month=${month}`)); setError(''); } catch (failure) { setError(failure.message); }
  }, [request, month]);
  useEffect(() => { load(); }, [load]);
  const name = (id) => machines.find((item) => item.id === id)?.name || id;
  const [y, m] = month.split('-').map(Number);
  const label = MONTH_LABEL.format(new Date(Date.UTC(y, m - 1, 1)));
  const row = (title, s) => <div className="m-stat-card m-surface"><span className="m-kicker">{title}</span>
    <strong>{s.dispenses} despachos</strong><span className="st-muted">{s.liters} L · {money(s.salesCents)}</span></div>;
  return <section className="m-surface" style={{ marginBottom: 19 }}>
    <div className="m-section-title"><span className="m-feature-icon"><Icon name="Store" size={20} /></span><div><h2>Mostrador vs. app</h2>
      <p>Ventas que hace el anfitrión desde su cuenta (mostrador) contra las de clientes con su propia app. Es la cifra del piloto EVA.</p></div></div>
    <div className="qj-actions" style={{ alignItems: 'center' }}>
      <button className="m-button" onClick={() => setMonth(shiftMonth(month, -1))} aria-label="Mes anterior"><Icon name="ChevronLeft" size={16} /></button>
      <strong style={{ textTransform: 'capitalize' }}>{label}</strong>
      <button className="m-button" onClick={() => setMonth(shiftMonth(month, 1))} disabled={month >= currentMonth()} aria-label="Mes siguiente"><Icon name="ChevronRight" size={16} /></button>
    </div>
    {error && <p role="alert" className="m-notice m-error">{error} <button onClick={load}>Reintentar</button></p>}
    {!data && !error && <p className="st-muted">Cargando…</p>}
    {data && !data.machines.length && <p className="st-muted">Sin ventas en este mes.</p>}
    {data?.machines.map((item) => <div key={item.machineId} style={{ marginTop: 14 }}>
      <p><b>{name(item.machineId)}</b> · {item.appShare === null ? 'sin ventas' : `${item.appShare}% por app`} · {item.appCustomers} {item.appCustomers === 1 ? 'cliente distinto' : 'clientes distintos'} con app</p>
      <div className="m-stat-grid" style={{ marginTop: 8, gridTemplateColumns: 'repeat(2,minmax(0,1fr))' }}>{row('Mostrador', item.counter)}{row('Clientes con app', item.app)}</div>
    </div>)}
  </section>;
}
