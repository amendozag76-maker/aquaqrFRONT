import React, { useCallback, useEffect, useState } from 'react';
import Icon from '../../components/AppIcon';
import ManagementDialog from './ManagementDialog';
import { money } from './useMachineManagement';
import { formatComplaintDate, cleanPhone } from '../../lib/complaints.mjs';
import { currentPushState, disablePush, enablePush, needsHomeScreen, playAlarm } from '../../lib/panelAlerts';
import './settlements.css';
import './complaints.css';
import './alerts.css';

const FILTERS = [['open', 'Pendientes'], ['resolved', 'Atendidas'], ['all', 'Todas']];

// Avisos en este celular: activar notificaciones, probarlas y la alarma del panel.
function PushCard({ request }) {
  const [state, setState] = useState('checking'), [busy, setBusy] = useState(false), [msg, setMsg] = useState(''), [error, setError] = useState('');
  useEffect(() => { currentPushState().then(setState).catch(() => setState('unsupported')); }, []);
  const run = async (fn) => { setBusy(true); setError(''); setMsg(''); try { await fn(); } catch (failure) { setError(failure.message); } finally { setBusy(false); } };
  const activate = () => run(async () => { setState(await enablePush(request)); setMsg('Listo: este celular ya recibe las alertas. Manda una prueba para oír cómo suena.'); });
  const test = () => run(async () => { const out = await request('/api/alerts/push/test', { method: 'POST' }); setMsg(out.sent ? `Prueba enviada a ${out.sent} ${out.sent === 1 ? 'dispositivo' : 'dispositivos'}. Debe llegarte en unos segundos.` : 'No hay celulares activos para tu cuenta.'); });
  const turnOff = () => run(async () => { setState(await disablePush(request)); setMsg('Este celular ya no recibirá alertas.'); });
  const homeScreen = needsHomeScreen();
  return <section className="m-surface al-push">
    <div className="m-section-title"><span className="m-feature-icon"><Icon name="BellRing" size={20} /></span><div><h2>Avisos en este celular</h2>
      <p>Te llega una notificación con sonido y vibración aunque no tengas la app abierta. Para que se oiga fuerte, súbele el volumen a las notificaciones de AGUA/24 en los ajustes de tu celular.</p></div></div>
    {homeScreen && <p className="m-notice">En iPhone primero agrega AGUA/24 a tu pantalla de inicio (botón Compartir → “Agregar a inicio”), ábrela desde ese ícono y vuelve aquí.</p>}
    {state === 'unsupported' && !homeScreen && <p className="m-notice m-error">Este navegador no permite notificaciones. Abre el panel en Chrome (Android) o desde el ícono en la pantalla de inicio (iPhone).</p>}
    {state === 'denied' && <p className="m-notice m-error">Bloqueaste las notificaciones de esta página. Actívalas en los ajustes del navegador (permisos del sitio app.agua24.com.mx) y recarga.</p>}
    <div className="qj-actions">
      {state === 'inactive' && <button className="m-button m-primary" onClick={activate} disabled={busy}><Icon name="BellRing" size={16} />{busy ? 'Activando…' : 'Activar alertas en este celular'}</button>}
      {state === 'active' && <span className="m-badge m-green"><Icon name="CheckCircle2" size={14} />Activadas en este celular</span>}
      {state === 'active' && <button className="m-button" onClick={test} disabled={busy}><Icon name="Send" size={16} />Mandar prueba</button>}
      <button className="m-button" onClick={playAlarm} type="button"><Icon name="Volume2" size={16} />Oír la alarma del panel</button>
      {state === 'active' && <button className="m-button" onClick={turnOff} disabled={busy}><Icon name="BellOff" size={16} />Desactivar</button>}
    </div>
    {msg && <p className="m-notice m-success">{msg}</p>}
    {error && <p role="alert" className="m-notice m-error">{error}</p>}
  </section>;
}

function CourtesyDialog({ alert, machine, request, onClose, onDone }) {
  const garrafon = machine?.pricePerGarrafonCents || 0;
  const options = garrafon ? [Math.round(garrafon / 8), Math.round(garrafon / 4), Math.round(garrafon / 2), garrafon] : [];
  const labels = ['⅛ garrafón', '¼ garrafón', '½ garrafón', '1 garrafón'];
  const [amountCents, setAmountCents] = useState(options[1] || ''), [custom, setCustom] = useState('');
  const [reason, setReason] = useState('Disculpa: tu garrafón salió con flujo bajo y pudo quedar corto'), [busy, setBusy] = useState(false), [error, setError] = useState('');
  const cents = custom !== '' ? Math.round(Number(custom) * 100) : Number(amountCents);
  const confirm = async () => {
    if (!(cents >= 100)) { setError('El monto mínimo es $1.00'); return; }
    if (reason.trim().length < 10) { setError('Escribe el motivo (mínimo 10 letras)'); return; }
    setBusy(true); setError('');
    try {
      const { courtesy } = await request('/api/courtesies/credit', { method: 'POST', body: JSON.stringify({ customerUserId: alert.customerUserId, amountCents: cents, reason: reason.trim(), machineId: alert.machineId }) });
      await request(`/api/alerts/manage/${encodeURIComponent(alert.id)}`, { method: 'PATCH', body: JSON.stringify({ courtesyId: courtesy.id }) });
      onDone(`Listo: ${money(cents)} abonados a ${alert.customer?.name || alert.customer?.email || 'el cliente'}.`);
    } catch (failure) { setError(failure.message); } finally { setBusy(false); }
  };
  return <ManagementDialog title="Compensar al cliente" description={`${alert.customer?.name || 'Cliente'} · ${alert.customer?.email || ''}`} busy={busy} onClose={onClose}>
    <div className="st-pay">
      <div className="st-meter-toggle" role="radiogroup" aria-label="Monto">{options.map((value, index) => <button key={labels[index]} type="button" role="radio" aria-checked={custom === '' && amountCents === value}
        className={custom === '' && amountCents === value ? 'is-current' : ''} onClick={() => { setAmountCents(value); setCustom(''); }}>{labels[index]} · {money(value)}</button>)}
        <input className="m-input ct-custom" type="number" min="1" step="0.01" value={custom} onChange={(event) => setCustom(event.target.value)} placeholder="Otro $" aria-label="Otro monto" /></div>
      <label className="m-field"><span>Motivo (lo ve el cliente)</span><input className="m-input" value={reason} maxLength={300} onChange={(event) => setReason(event.target.value)} /></label>
      <p className="st-muted">Lo absorbe Agua/24. Se abona al saldo del cliente que estaba llenando.</p>
      {error && <p role="alert" className="m-notice m-error">{error}</p>}
      <div className="m-dialog-actions"><button type="button" className="m-button" onClick={onClose} disabled={busy}>Cancelar</button>
        <button type="button" className="m-button m-primary" onClick={confirm} disabled={busy}><Icon name="Wallet" size={16} />{busy ? 'Un momento…' : `Abonar ${cents >= 100 ? money(cents) : ''}`}</button></div>
    </div>
  </ManagementDialog>;
}

function whatsappFor(alert, machineName) {
  const phone = cleanPhone(alert.customer?.phone);
  if (!phone) return '';
  const text = `Hola ${alert.customer?.name || ''}, somos Agua/24. Vimos que tu garrafón en la máquina ${machineName || alert.machineId} salió con flujo bajo y pudo quedar corto. Una disculpa: ya te abonamos saldo a tu cuenta.`;
  return `https://wa.me/52${phone}?text=${encodeURIComponent(text)}`;
}

function AlertCard({ alert, machine, request, onChanged }) {
  const [giving, setGiving] = useState(false), [note, setNote] = useState(''), [busy, setBusy] = useState(false), [notice, setNotice] = useState(''), [error, setError] = useState('');
  const resolve = async (resolved) => {
    setBusy(true); setError('');
    try { await request(`/api/alerts/manage/${encodeURIComponent(alert.id)}`, { method: 'PATCH', body: JSON.stringify({ resolved, note: note.trim() || undefined }) }); onChanged(); }
    catch (failure) { setError(failure.message); } finally { setBusy(false); }
  };
  const d = alert.data || {};
  const wa = whatsappFor(alert, machine?.name);
  const open = !alert.resolvedAt;
  return <li className={`m-surface al-card ${open ? 'is-open' : ''}`}>
    <div className="qj-head"><div><p className="m-kicker">{({ LOW_FLOW: 'FLUJO BAJO', AUTO_RESET: 'REINICIO AUTOMÁTICO', STUCK_MACHINE: 'MÁQUINA TRABADA', PART_SOON: 'PIEZA POR CAMBIAR', PART_DUE: 'TOCA CAMBIAR PIEZA', PART_CHECK: 'REVISAR PIEZA' })[alert.type] || alert.type} · {formatComplaintDate(alert.createdAt)}</p><h2>{alert.title}</h2>
      <p className="st-muted">Máquina {machine?.name ? `${machine.name} · ` : ''}{alert.machineId}</p></div>
      <span className={`m-badge ${open ? 'm-red' : 'm-green'}`}>{open ? 'Pendiente' : 'Atendida'}</span></div>
    <p>{alert.message}</p>
    <ul className="ct-confirm">
      <li><span>Cliente</span><b>{alert.customer?.name || 'Sin nombre'} · {alert.customer?.email || '—'}{alert.customer?.phone ? ` · ${alert.customer.phone}` : ''}</b></li>
      <li><span>Caudal</span><b>{d.avgLowLpm ?? '?'} L/min promedio · mínimo {d.minLpm ?? '?'} L/min · {d.lowSeconds ?? '?'} s lento (alerta debajo de {d.thresholdLpm ?? 2.5} L/min)</b></li>
      {d.liters && <li><span>Garrafón</span><b>{d.liters} L</b></li>}
      {alert.courtesyId && <li><span>Cortesía</span><b>Ya se le abonó saldo</b></li>}
      {alert.resolvedByName && <li><span>Atendió</span><b>{alert.resolvedByName} · {formatComplaintDate(alert.resolvedAt)}{alert.resolutionNote ? ` · ${alert.resolutionNote}` : ''}</b></li>}
    </ul>
    <div className="qj-actions">
      {alert.customerUserId && !alert.courtesyId && <button className="m-button" onClick={() => setGiving(true)} disabled={busy}><Icon name="Gift" size={16} />Compensar al cliente</button>}
      {wa && <a className="m-button" href={wa} target="_blank" rel="noopener noreferrer"><Icon name="MessageCircle" size={16} />Escribirle por WhatsApp</a>}
    </div>
    {open ? <div className="ct-search"><input className="m-input" value={note} maxLength={500} onChange={(event) => setNote(event.target.value)} placeholder="Qué hiciste (opcional)" />
      <button className="m-button m-primary" onClick={() => resolve(true)} disabled={busy}><Icon name="CheckCircle2" size={16} />Marcar atendida</button></div>
      : <div className="qj-actions"><button className="m-button" onClick={() => resolve(false)} disabled={busy}>Reabrir</button></div>}
    {notice && <p className="m-notice m-success">{notice}</p>}
    {error && <p role="alert" className="m-notice m-error">{error}</p>}
    {giving && <CourtesyDialog alert={alert} machine={machine} request={request} onClose={() => setGiving(false)} onDone={(text) => { setGiving(false); setNotice(text); onChanged(); }} />}
  </li>;
}

export default function Alerts({ request, machines = [], onCountChange }) {
  const [filter, setFilter] = useState('open'), [items, setItems] = useState(null), [error, setError] = useState('');
  const load = useCallback(async () => {
    try { const data = await request(`/api/alerts/manage?status=${filter}`); setItems(data.items || []); setError(''); }
    catch (failure) { setError(failure.message); }
    onCountChange?.();
  }, [request, filter, onCountChange]);
  useEffect(() => { load(); const timer = setInterval(load, 30000); return () => clearInterval(timer); }, [load]);
  return <div className="st-page">
    <section className="st-heading"><div><p className="m-kicker">OPERACIÓN</p><h1>Alertas</h1>
      <p>Avisos de las máquinas mientras despachan, como agua saliendo con flujo bajo. La máquina sigue dando servicio: tú revisas, compensas al cliente y la marcas atendida.</p></div></section>
    <PushCard request={request} />
    <section className="m-surface">
      <div className="st-meter-toggle qj-filters" role="radiogroup" aria-label="Filtrar alertas">{FILTERS.map(([key, label]) => <button key={key} type="button" role="radio" aria-checked={filter === key} className={filter === key ? 'is-current' : ''} onClick={() => setFilter(key)}>{label}</button>)}</div>
      {error && <p role="alert" className="m-notice m-error">{error} <button onClick={load}>Reintentar</button></p>}
      {!items && !error && <p className="st-muted">Cargando…</p>}
      {items && !items.length && <p className="st-muted">{filter === 'open' ? 'Sin alertas pendientes. Todo en orden.' : 'No hay alertas aquí.'}</p>}
    </section>
    {items?.length > 0 && <ul className="al-list">{items.map((alert) => <AlertCard key={alert.id} alert={alert} machine={machines.find((item) => item.id === alert.machineId)} request={request} onChanged={load} />)}</ul>}
  </div>;
}
