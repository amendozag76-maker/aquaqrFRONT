import React, { useCallback, useEffect, useState } from 'react';
import Icon from '../../components/AppIcon';
import SanitizationForm from '../../components/maintenance/SanitizationForm';
import LogbookDownload from '../../components/maintenance/LogbookDownload';
import { useAuth } from '@clerk/react';
import { managementBlob } from '../../lib/management';
import { fileToDataUrl, formatDate, imageFileToDataUrl, lateText, LEVEL_LABELS, nextSanitizationText, openDataUrl, weekdaysText } from '../../lib/maintenanceMedia';
import '../../components/maintenance/maintenance.css';
import Fold from './Fold';

const KIND_LABELS = { SANITIZATION: 'Sanitización', TECHNICAL: 'Revisión técnica', LAB: 'Laboratorio', EVENT: 'Mantenimiento' };
const EVENT_TYPES = [
  ['SEDIMENT_FILTER', 'Cambio de cartucho de sedimentos'], ['CARBON_FILTER', 'Cambio de cartucho de carbón'], ['MIXED_FILTER', 'Cambio de filtro mixto'],
  ['MEMBRANE', 'Cambio de membrana'], ['UV_LAMP', 'Cambio de lámpara UV'], ['SOFTENER_RESIN', 'Cambio de resina del suavizador'],
  ['BACKWASH', 'Retrolavado'], ['SOFTENER_REGEN', 'Regeneración del suavizador'], ['OTHER', 'Otro'],
];

// Revisión técnica en el orden de trabajo en sitio: tres vasos de muestra
// (entrada, después del suavizador y salida) medidos prueba por prueba, y luego la máquina.
// photo: 'required' | 'optional' | 'none' | función según lo capturado. Debe coincidir con el servidor.
const SAMPLE_TESTS = [
  { icon: 'Gauge', test: 'TDS', note: 'Medidor de pluma · foto del número', tone: 'tds', fields: [
    { key: 'tdsIn', point: 'Entrada', unit: 'ppm', label: 'TDS de entrada (ppm)', type: 'number', photo: 'required', range: { max: 1000 }, hint: 'NOM-127: máx. 1,000 ppm' },
    { key: 'tdsSoft', point: 'Suavizador', unit: 'ppm', label: 'TDS después del suavizador (ppm)', type: 'number', photo: 'required', hint: 'Control interno' },
    { key: 'tdsOut', point: 'Salida', unit: 'ppm', label: 'TDS del producto (ppm)', type: 'number', photo: 'required', range: { max: 350 }, target: { min: 120, max: 200 }, hint: 'Objetivo de sabor: 120 – 200 · control interno máx. 350 (NOM-127: 1,000)' },
  ] },
  { icon: 'FlaskConical', test: 'Dureza', note: 'Kit de gotas · solo el número', tone: 'hard', fields: [
    { key: 'hardnessIn', point: 'Entrada', unit: 'mg/L', label: 'Dureza de entrada (mg/L)', type: 'number', photo: 'none', range: { max: 500 }, hint: 'NOM-127: máx. 500 mg/L' },
    { key: 'hardnessOut', point: 'Suavizador', unit: 'mg/L', label: 'Dureza después del suavizador (mg/L)', type: 'number', photo: 'none', range: { max: 50 }, hint: 'Control interno: cerca de 0 (alerta arriba de 50)' },
  ] },
  { icon: 'TestTube', test: 'Cloro', note: 'Kit de color · foto del vaso', tone: 'chlorine', fields: [
    { key: 'chlorineIn', point: 'Entrada', unit: 'mg/L', label: 'Cloro de entrada (mg/L)', type: 'number', photo: 'required', range: { min: 0.2, max: 1.5 }, hint: 'NOM-127: 0.2 – 1.5 mg/L · si no trae, pon 0' },
    { key: 'chlorineAddedMl', point: 'Cloro agregado al tanque', unit: 'ml', label: 'Cloro agregado al tanque (ml)', type: 'number', photo: 'optional', hint: 'Agrega según el nivel del tanque de 250 L: lleno 6 ml · ¾ 4.5 ml · mitad 3 ml · ¼ 1.5 ml', when: (v) => !isEmpty(v.chlorineIn) && Number(v.chlorineIn) === 0 },
    { key: 'chlorineSoft', point: 'Suavizador', unit: 'mg/L', label: 'Cloro después del suavizador (mg/L)', type: 'number', photo: 'required', range: { max: 0.1 }, hint: 'Debe ser 0 (ya pasó el carbón) · alerta arriba de 0.1' },
    { key: 'freeChlorine', point: 'Salida', unit: 'mg/L', label: 'Cloro libre del producto (mg/L)', type: 'number', photo: 'required', range: { max: 0 }, hint: 'Debe ser 0 · si marca algo, revisa el carbón (NOM-201: máx. 0.1)' },
  ] },
  { icon: 'Pipette', test: 'pH', note: 'Foto del resultado', tone: 'ph', fields: [
    { key: 'phIn', point: 'Entrada', unit: 'pH', label: 'pH de entrada', type: 'number', photo: 'required', range: { min: 6.5, max: 8.5 }, hint: 'NOM-127: 6.5 – 8.5' },
    { key: 'ph', point: 'Salida', unit: 'pH', label: 'pH del producto', type: 'number', photo: 'required', range: { min: 6.5, max: 8.5 }, hint: 'NOM-127: 6.5 – 8.5' },
  ] },
];
const MACHINE_GROUPS = [
  { group: 'Filtros', icon: 'Filter', tone: 'filters', note: 'Foto si se cambió', fields: [
    { key: 'sedimentFilter', label: 'Sedimentos', type: 'select', options: ['Limpio', 'Sucio', 'Se cambió'], photo: (v) => (v.sedimentFilter === 'Se cambió' ? 'required' : 'optional') },
    { key: 'carbonFilter', label: 'Mixto (carbón)', type: 'select', options: ['Bien', 'Sucio', 'Se cambió'], photo: (v) => (v.carbonFilter === 'Se cambió' ? 'required' : 'optional') },
  ] },
  { group: 'Suavizador', icon: 'Container', tone: 'softener', note: 'Foto del tanque de salmuera', fields: [
    { key: 'softenerSalt', label: 'Sal del suavizador', type: 'select', options: ['Bien', 'Se rellenó'], photo: 'required', hint: 'Foto del tanque de salmuera' },
    { key: 'valveClocks', label: 'Relojes de las válvulas', type: 'photo', photo: 'optional', hint: 'Para saber cuándo tocan retrolavado y regeneración' },
  ] },
  { group: 'Ósmosis y llenado', icon: 'Droplets', tone: 'ro', note: 'Confirma los litros reales', fields: [
    { key: 'membraneReplaced', label: '¿Se cambió la membrana?', type: 'bool', photo: (v) => (v.membraneReplaced ? 'required' : 'optional') },
    { key: 'volume5Ok', label: '¿Salen 5 L reales?', type: 'bool', photo: 'optional' },
    { key: 'volume10Ok', label: '¿Salen 10 L reales?', type: 'bool', photo: 'optional' },
    { key: 'volume20Ok', label: '¿Salen 20 L reales?', type: 'bool', photo: 'optional', hint: 'Si alguno no, ajusta el llenado en Controles' },
  ] },
  { group: 'Lámpara UV', icon: 'Sun', tone: 'uv', note: 'Foto de la lámpara encendida', fields: [
    { key: 'uvOn', label: '¿Enciende?', type: 'bool', photo: 'required' },
    { key: 'quartzCleaned', label: '¿Se limpió el tubo de cuarzo?', type: 'bool', photo: 'optional' },
    { key: 'uvReplaced', label: '¿Se cambió la lámpara?', type: 'bool', photo: (v) => (v.uvReplaced ? 'required' : 'optional') },
  ] },
  { group: 'General', icon: 'ShieldCheck', tone: 'general', note: 'Foto si hay un problema', fields: [
    { key: 'leaks', label: '¿Hay fugas?', type: 'bool', photo: (v) => (v.leaks ? 'required' : 'optional') },
    { key: 'partnerSanitizationOk', label: '¿La sanitización semanal se ve bien?', type: 'bool', photo: (v) => (v.partnerSanitizationOk === false ? 'required' : 'optional') },
  ] },
];
const MACHINE_FIELDS = MACHINE_GROUPS.flatMap((group) => group.fields);
const ALL_TECH_FIELDS = [...SAMPLE_TESTS.flatMap((group) => group.fields), ...MACHINE_FIELDS];
const LEGACY_LABELS = { rawChlorinePresent: '¿El agua cruda trae cloro?', chlorineAfterCarbon: '¿Hay cloro después del carbón?', backwashDone: 'Retrolavado del filtro', softenerRegenerated: 'Regeneración del suavizador', deepSanitized: 'Sanitizado profundo', pumpPressurePsi: 'Presión de la bomba', fillSeconds: 'Segundos para llenar 20 L', volumeOk: '¿Salieron 20 L reales?' };
const FIELD_LABELS = { ...LEGACY_LABELS, ...Object.fromEntries(ALL_TECH_FIELDS.map((field) => [field.key, field.label])), sedimentFilter: 'Filtro de sedimentos', carbonFilter: 'Filtro mixto (carbón)', uvOn: '¿La lámpara UV enciende?', uvReplaced: '¿Se cambió la lámpara UV?' };
const MAX_FIELD_PHOTOS = 2;
const isEmpty = (value) => value === undefined || value === null || value === '';
const outOfRange = (field, value) => Boolean(field.range && !isEmpty(value) && ((field.range.min !== undefined && Number(value) < field.range.min) || (field.range.max !== undefined && Number(value) > field.range.max)));
const photoRule = (field, values) => (typeof field.photo === 'function' ? field.photo(values) : field.photo || 'optional');

function StatusCard({ icon, title, value, detail, tone }) {
  return <div className={`mt-status mt-tone-${tone || 'neutral'}`}><Icon name={icon} size={20} /><div><span>{title}</span><strong>{value}</strong>{detail && <small>{detail}</small>}</div></div>;
}

function PhotoButton({ label, photos, onAdd, onRemove, rule, missing }) {
  if (rule === 'none') return <span className="tr-nophoto" aria-hidden="true" />;
  const full = photos.length >= MAX_FIELD_PHOTOS;
  return <div className="tr-photo-cell">
    {!full && <label className={`tr-cam${photos.length ? ' has-photo' : ''}${missing ? ' is-missing' : ''}${rule === 'optional' && !photos.length ? ' is-optional' : ''}`}>
      <Icon name={photos.length ? 'CircleCheck' : 'Camera'} size={20} />
      {photos.length ? <span className="tr-cam-count">{photos.length}</span> : null}
      <input type="file" accept="image/*" capture="environment" onChange={onAdd} hidden aria-label={`${photos.length ? 'Otra foto' : 'Tomar foto'} de ${label}${rule === 'optional' ? ' (opcional)' : ''}`} />
    </label>}
    {full && <span className="tr-cam has-photo"><Icon name="CircleCheck" size={20} /><span className="tr-cam-count">{photos.length}</span></span>}
  </div>;
}

function Thumbs({ label, photos, onRemove }) {
  if (!photos.length) return null;
  return <div className="tr-thumbs">{photos.map((photo, index) => <div className="mt-photo mt-photo-sm" key={index}><img src={photo} alt={`Foto de ${label} ${index + 1}`} /><button type="button" aria-label={`Quitar foto de ${label}`} onClick={() => onRemove(index)}><Icon name="X" size={12} /></button></div>)}</div>;
}

function Choice({ id, field, value, onChange }) {
  const options = field.type === 'bool' ? [[true, 'Sí'], [false, 'No']] : field.options.map((option) => [option, option]);
  return <div className="tr-choice" role="radiogroup" aria-labelledby={id}>
    {options.map(([optionValue, text]) => <button type="button" key={text} role="radio" aria-checked={value === optionValue} className={value === optionValue ? 'is-on' : ''} onClick={() => onChange(value === optionValue ? undefined : optionValue)}>{text}</button>)}
  </div>;
}

export function TechnicalForm({ onSubmit }) {
  const [values, setValues] = useState({}), [photos, setPhotos] = useState({}), [extra, setExtra] = useState([]), [notes, setNotes] = useState('');
  const [busy, setBusy] = useState(false), [error, setError] = useState(''), [saved, setSaved] = useState(null), [tried, setTried] = useState(false);
  const set = (key, value) => { setValues((current) => ({ ...current, [key]: value })); setError(''); };
  const applies = (field) => !field.when || field.when(values);
  const readPhoto = async (event) => { const file = event.target.files?.[0]; event.target.value = ''; return file ? imageFileToDataUrl(file) : null; };
  const addFieldPhoto = (key) => async (event) => {
    try { const data = await readPhoto(event); if (data) setPhotos((current) => ({ ...current, [key]: [...(current[key] || []), data].slice(0, MAX_FIELD_PHOTOS) })); setError(''); }
    catch (failure) { setError(failure.message); }
  };
  const removeFieldPhoto = (key) => (index) => setPhotos((current) => ({ ...current, [key]: (current[key] || []).filter((_, i) => i !== index) }));
  const addExtra = async (event) => { try { const data = await readPhoto(event); if (data) setExtra((current) => [...current, data].slice(0, 3)); } catch (failure) { setError(failure.message); } };
  const needed = ALL_TECH_FIELDS.filter(applies);
  const photoMissing = (field) => photoRule(field, values) === 'required' && !(photos[field.key] || []).length;
  const submit = async (event) => {
    event.preventDefault(); if (busy) return;
    setTried(true);
    const missingValue = needed.find((field) => field.type !== 'photo' && isEmpty(values[field.key]));
    if (missingValue) { setError(`Falta capturar: ${missingValue.label}`); return; }
    const missingPhoto = needed.find(photoMissing);
    if (missingPhoto) { setError(`Falta foto en: ${missingPhoto.label}`); return; }
    const byField = Object.fromEntries(needed.filter((field) => photoRule(field, values) !== 'none' && (photos[field.key] || []).length).map((field) => [field.key, photos[field.key]]));
    const readings = Object.fromEntries(needed.filter((field) => field.type !== 'photo').map((field) => [field.key, values[field.key]]));
    setBusy(true); setError('');
    try { const data = await onSubmit({ readings, photos: { byField, extra }, notes }); setSaved(data?.record?.data || {}); }
    catch (failure) { setError(failure.message); } finally { setBusy(false); }
  };
  if (saved) return <div className="mt-success" role="status"><Icon name="CircleCheck" size={22} /><div><strong>Revisión técnica guardada</strong><span>Registro guardado.{saved.offTarget?.length ? ` · Fuera del objetivo de sabor: ${saved.offTarget.map((key) => FIELD_LABELS[key] || key).join(', ')}` : ''}{saved.outOfRange?.length ? ` · Fuera de rango: ${saved.outOfRange.map((key) => FIELD_LABELS[key] || key).join(', ')}` : ''}</span></div></div>;
  const pending = needed.filter(photoMissing).length;
  const filled = needed.filter((field) => field.type !== 'photo' && !isEmpty(values[field.key])).length;
  const total = needed.filter((field) => field.type !== 'photo').length;
  const row = (field, title, sub) => {
    const bad = outOfRange(field, values[field.key]);
    const offTarget = !bad && field.target && !isEmpty(values[field.key]) && (Number(values[field.key]) < field.target.min || Number(values[field.key]) > field.target.max);
    const rule = photoRule(field, values);
    const missingValue = tried && field.type !== 'photo' && isEmpty(values[field.key]);
    const id = `tech-${field.key}`;
    return <div key={field.key} className={`tr-row${bad ? ' is-out' : ''}${missingValue ? ' is-missing' : ''}${field.type === 'bool' || field.type === 'select' ? ' is-choice' : ''}`}>
      <div className="tr-label"><label htmlFor={id} id={`${id}-l`}>{title}</label>{bad ? <small className="mt-out">Fuera de rango · {field.hint}</small> : offTarget ? <small className="mt-offtarget">Fuera del objetivo de sabor ({field.target.min} – {field.target.max}) · ajusta la mezcla del suavizador</small> : (sub || field.hint) && <small>{sub || field.hint}</small>}</div>
      <div className="tr-input">
        {field.type === 'number' && <div className="tr-num"><input id={id} type="number" inputMode="decimal" step="any" min="0" placeholder="—" value={values[field.key] ?? ''} onChange={(event) => set(field.key, event.target.value)} aria-invalid={bad || undefined} />{field.unit && <span>{field.unit}</span>}</div>}
        {(field.type === 'bool' || field.type === 'select') && <Choice id={`${id}-l`} field={field} value={values[field.key]} onChange={(value) => set(field.key, value)} />}
        {field.type === 'photo' && <small className="tr-optional">Opcional</small>}
      </div>
      <PhotoButton label={field.label} photos={photos[field.key] || []} onAdd={addFieldPhoto(field.key)} onRemove={removeFieldPhoto(field.key)} rule={rule} missing={tried && photoMissing(field)} />
      <Thumbs label={field.label} photos={photos[field.key] || []} onRemove={removeFieldPhoto(field.key)} />
    </div>;
  };
  return <form className="mt-form tr-form" onSubmit={submit} noValidate>
    <div className="tr-progress"><span><strong>{filled}/{total}</strong> datos</span><span className={pending ? 'is-pending' : 'is-done'}><Icon name="Camera" size={14} /> {pending ? `Faltan ${pending} foto${pending === 1 ? '' : 's'}` : 'Fotos listas'}</span></div>

    <section className="tr-section tr-samples">
      <header><span className="tr-step">1</span><div><h3>Muestras</h3><p>Tres vasos: entrada, después del suavizador y salida</p></div></header>
      {SAMPLE_TESTS.map((group) => <div key={group.test} className={`tr-test tr-tone-${group.tone}`}>
        <div className="tr-test-head"><strong><Icon name={group.icon} size={17} />{group.test}</strong><small>{group.note}</small></div>
        {group.fields.filter(applies).map((field) => row(field, field.point))}
      </div>)}
    </section>

    <section className="tr-section tr-machine">
      <header><span className="tr-step">2</span><div><h3>En la máquina</h3><p>Foto solo si algo se cambió, se rellenó o está mal</p></div></header>
      {MACHINE_GROUPS.map((group) => <div key={group.group} className={`tr-test tr-tone-${group.tone}`}>
        <div className="tr-test-head"><strong><Icon name={group.icon} size={17} />{group.group}</strong><small>{group.note}</small></div>
        {group.fields.filter(applies).map((field) => row(field, field.label))}
      </div>)}
    </section>

    <section className="tr-section tr-extra">
      <header><span className="tr-step">3</span><div><h3>Notas y fotos extra</h3><p>Opcional</p></div></header>
      <div className="mt-photos">{extra.map((photo, index) => <div className="mt-photo" key={index}><img src={photo} alt={`Foto extra ${index + 1}`} /><button type="button" aria-label={`Quitar foto extra ${index + 1}`} onClick={() => setExtra((current) => current.filter((_, i) => i !== index))}><Icon name="X" size={14} /></button></div>)}
        {extra.length < 3 && <label className="mt-photo-add"><Icon name="Camera" size={22} /><span>Agregar foto</span><input type="file" accept="image/*" capture="environment" onChange={addExtra} hidden /></label>}</div>
      <label className="mt-notes"><span>Observaciones</span><textarea rows={3} maxLength={1000} value={notes} onChange={(event) => setNotes(event.target.value)} /></label>
    </section>
    {error && <p className="mt-error" role="alert">{error}</p>}
    <button className="mt-submit" type="submit" disabled={busy}>{busy ? 'Guardando…' : 'Guardar revisión técnica'}</button>
  </form>;
}

function LabForm({ onSubmit }) {
  const today = new Date().toISOString().slice(0, 10);
  const [form, setForm] = useState({ performedAt: today, result: '', laboratory: 'INESA', parameters: 'Coliformes totales, color verdadero y turbiedad', actionTaken: '' });
  const [report, setReport] = useState(null), [reportName, setReportName] = useState('');
  const [busy, setBusy] = useState(false), [error, setError] = useState(''), [saved, setSaved] = useState(false);
  const pick = async (event) => {
    const file = event.target.files?.[0]; event.target.value = '';
    if (!file) return;
    try { setReport(file.type === 'application/pdf' ? await fileToDataUrl(file) : await imageFileToDataUrl(file, { maxSide: 2000, quality: 0.8 })); setReportName(file.name); setError(''); }
    catch (failure) { setError(failure.message); }
  };
  const submit = async (event) => {
    event.preventDefault(); if (busy) return;
    if (!form.result) { setError('Indica si el resultado fue apto'); return; }
    if (!report) { setError('Adjunta el reporte del laboratorio (PDF o foto)'); return; }
    if (form.result === 'NO_APTO' && !form.actionTaken.trim()) { setError('Indica la acción tomada ante el resultado no apto'); return; }
    setBusy(true); setError('');
    try { await onSubmit({ ...form, report }); setSaved(true); } catch (failure) { setError(failure.message); } finally { setBusy(false); }
  };
  if (saved) return <div className="mt-success" role="status"><Icon name="CircleCheck" size={22} /><div><strong>Análisis guardado</strong><span>El cliente lo verá en "Ver último análisis".</span></div></div>;
  return <form className="mt-form" onSubmit={submit}><div className="mt-grid">
    <label className="mt-field"><span>Fecha del análisis</span><input type="date" max={today} value={form.performedAt} onChange={(event) => setForm({ ...form, performedAt: event.target.value })} /></label>
    <label className="mt-field"><span>Resultado</span><select value={form.result} onChange={(event) => { setForm({ ...form, result: event.target.value }); setError(''); }}><option value="">—</option><option value="APTO">Apto (cumple)</option><option value="NO_APTO">No apto</option></select></label>
    <label className="mt-field"><span>Laboratorio</span><input value={form.laboratory} maxLength={120} onChange={(event) => setForm({ ...form, laboratory: event.target.value })} /></label>
    <label className="mt-field"><span>Parámetros</span><input value={form.parameters} maxLength={300} onChange={(event) => setForm({ ...form, parameters: event.target.value })} /></label>
    <label className="mt-field"><span>Acción tomada</span><input value={form.actionTaken} maxLength={500} placeholder={form.result === 'NO_APTO' ? 'Ej. Sanitizado profundo y nuevo muestreo' : 'Ninguna, resultado conforme'} onChange={(event) => setForm({ ...form, actionTaken: event.target.value })} /><small>Aparece en la bitácora de análisis para COFEPRIS.</small></label>
  </div>
    <label className="mt-photo-add mt-file"><Icon name="FileUp" size={20} /><span>{reportName || 'Adjuntar reporte (PDF o foto)'}</span><input type="file" accept="application/pdf,image/*" onChange={pick} hidden /></label>
    {form.result === 'NO_APTO' && <p className="mt-warn">Con un resultado no apto, la máquina deja de mostrar "Agua verificada" a los clientes.</p>}
    {error && <p className="mt-error" role="alert">{error}</p>}
    <button className="mt-submit" type="submit" disabled={busy}>{busy ? 'Guardando…' : 'Guardar análisis'}</button>
  </form>;
}

function EventForm({ onSubmit }) {
  const today = new Date().toISOString().slice(0, 10);
  const [eventType, setEventType] = useState(''), [performedAt, setPerformedAt] = useState(today), [notes, setNotes] = useState(''), [photos, setPhotos] = useState([]);
  const [busy, setBusy] = useState(false), [error, setError] = useState(''), [saved, setSaved] = useState(null);
  const [priorUse, setPriorUse] = useState(''), [internalNote, setInternalNote] = useState('');
  const isPart = ['SEDIMENT_FILTER', 'CARBON_FILTER', 'MIXED_FILTER', 'MEMBRANE', 'UV_LAMP', 'SOFTENER_RESIN'].includes(eventType);
  const addPhoto = async (event) => {
    const file = event.target.files?.[0]; event.target.value = '';
    if (!file) return;
    try { const data = await imageFileToDataUrl(file); setPhotos((current) => [...current, data].slice(0, 2)); setError(''); } catch (failure) { setError(failure.message); }
  };
  const submit = async (event) => {
    event.preventDefault(); if (busy) return;
    if (!eventType) { setError('Elige el tipo de mantenimiento'); return; }
    if (eventType === 'OTHER' && !notes.trim()) { setError('Describe el mantenimiento realizado'); return; }
    setBusy(true); setError('');
    try { await onSubmit({ eventType, performedAt, notes, photos, priorUseDays: isPart && priorUse ? Number(priorUse) : undefined, internalNote: internalNote.trim() || undefined }); setSaved(EVENT_TYPES.find(([key]) => key === eventType)?.[1]); }
    catch (failure) { setError(failure.message); } finally { setBusy(false); }
  };
  if (saved) return <div className="mt-success" role="status"><Icon name="CircleCheck" size={22} /><div><strong>Mantenimiento registrado</strong><span>{saved}. Ya aparece en la bitácora.</span></div></div>;
  return <form className="mt-form" onSubmit={submit} noValidate>
    <p className="mt-hint">Registra un cambio o servicio suelto sin hacer toda la revisión técnica.</p>
    <fieldset className="mt-group"><legend>Tipo de mantenimiento</legend><div className="mt-event-types">
      {EVENT_TYPES.map(([key, label]) => <label key={key} className="mt-check"><input type="radio" name="event-type" value={key} checked={eventType === key} onChange={() => { setEventType(key); setError(''); }} /><span>{label}</span></label>)}
    </div></fieldset>
    <label className="mt-field"><span>Fecha</span><input type="date" max={today} value={performedAt} onChange={(event) => setPerformedAt(event.target.value)} /></label>
    {isPart && <label className="mt-field"><span>Días de uso que ya traía la pieza (opcional)</span><input type="number" min="0" max="3650" inputMode="numeric" placeholder="0 si es nueva" value={priorUse} onChange={(event) => setPriorUse(event.target.value)} /></label>}
    <label className="mt-notes"><span>Notas {eventType === 'OTHER' ? '*' : '(opcional)'}</span><textarea rows={2} maxLength={500} value={notes} placeholder="Ej. Membrana 75 GPD nueva, número de lote…" onChange={(event) => setNotes(event.target.value)} /></label>
    <label className="mt-notes"><span>Nota interna (opcional, no sale en la bitácora de COFEPRIS)</span><textarea rows={2} maxLength={300} value={internalNote} placeholder="Ej. venía de otra ubicación, proveedor, costo…" onChange={(event) => setInternalNote(event.target.value)} /></label>
    <div className="mt-photos-label">Fotos (opcional, hasta 2)</div>
    <div className="mt-photos">{photos.map((photo, index) => <div className="mt-photo" key={index}><img src={photo} alt={`Foto ${index + 1}`} /><button type="button" aria-label={`Quitar foto ${index + 1}`} onClick={() => setPhotos((current) => current.filter((_, i) => i !== index))}><Icon name="X" size={14} /></button></div>)}
      {photos.length < 2 && <label className="mt-photo-add"><Icon name="Camera" size={22} /><span>Agregar foto</span><input type="file" accept="image/*" capture="environment" onChange={addPhoto} hidden /></label>}</div>
    {error && <p className="mt-error" role="alert">{error}</p>}
    <button className="mt-submit" type="submit" disabled={busy}>{busy ? 'Guardando…' : 'Guardar mantenimiento'}</button>
  </form>;
}

const PART_STATUS = { OK: ['m-green', 'Bien'], SOON: ['m-amber', 'Pronto'], CHECK: ['m-amber', 'Revisar'], DUE: ['m-red', 'Toca cambiar'], UNKNOWN: ['', 'Sin registro'] };
const fmtDate = (value) => (value ? new Date(value).toLocaleDateString('es-MX', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'America/Mexico_City' }) : '—');
const fmtLife = (days) => (days >= 365 ? `${Math.round(days / 30.4)} meses` : days >= 60 ? `${Math.round(days / 30.4)} meses` : `${days} días`);

// Vida de las piezas e historial de reposición: tablero con una tarjeta por pieza.
function PartsLife({ base, request, reloadKey }) {
  const [info, setInfo] = useState(null), [error, setError] = useState('');
  useEffect(() => { let on = true; request(`${base}/components`).then((r) => on && setInfo(r)).catch((e) => on && setError(e.message)); return () => { on = false; }; }, [base, request, reloadKey]);
  const next = info?.components.filter((c) => c.installedAt).sort((a, b) => a.daysLeft - b.daysLeft)[0];
  const attention = info?.components.filter((c) => ['SOON', 'CHECK', 'DUE'].includes(c.status)).length || 0;
  const subText = next ? `Próximo cambio: ${next.label} · ${fmtDate(next.dueAt)}${attention ? ` · ${attention} por atender` : ''}` : 'Cuándo toca cambiar cada filtro, la membrana y la lámpara UV.';
  return <Fold icon="Gauge" title="Vida de las piezas" sub={subText} badge={attention ? <span className="m-badge m-amber">{attention}</span> : null}>
    {error && <p className="mt-error">{error}</p>}
    {!info && !error && <p className="mt-hint">Cargando…</p>}
    {info && <>
      <div className="pl-summary">
        <div><span>Próximo cambio</span><strong>{next ? next.label : '—'}</strong><small>{next ? `${fmtDate(next.dueAt)} · faltan ${next.daysLeft} días` : 'Sin piezas registradas'}</small></div>
        <div className={attention ? 'pl-warn' : ''}><span>Requieren atención</span><strong>{attention}</strong><small>{attention ? 'Revisa las marcadas en amarillo o rojo' : 'Todas bien'}</small></div>
      </div>
      <div className="pl-grid">{info.components.map((c) => {
        const [tone, label] = PART_STATUS[c.status] || PART_STATUS.UNKNOWN;
        const pct = Math.min(100, c.percent || 0);
        return <article key={c.key} className={`pl-card pl-${c.status.toLowerCase()}`}>
          <header><h3>{c.label}</h3><span className={`m-badge ${tone}`}>{label}</span></header>
          {c.installedAt ? <>
            <div className="pl-life"><div className="pl-bar"><i style={{ width: `${pct}%` }} /></div><b>{c.percent}%</b></div>
            <dl>
              <div><dt>Próximo cambio</dt><dd>{fmtDate(c.dueAt)}</dd></div>
              <div><dt>{c.daysLeft > 0 ? 'Faltan' : 'Vencida hace'}</dt><dd>{Math.abs(c.daysLeft)} días</dd></div>
              <div><dt>Días de uso</dt><dd>{c.usedDays}{c.priorUseDays ? <small> ({c.priorUseDays} previos)</small> : null}</dd></div>
              <div><dt>Vida esperada</dt><dd>{fmtLife(c.lifeDays)}</dd></div>
              <div><dt>Instalada</dt><dd>{fmtDate(c.installedAt)}</dd></div>
              <div><dt>Litros despachados</dt><dd>{c.liters.toLocaleString('es-MX')} L</dd></div>
            </dl>
            <p className="pl-basis"><Icon name="Info" size={13} />{c.basis}</p>
            {c.qualityNote && <p className="pl-note"><Icon name="TriangleAlert" size={14} />{c.qualityNote}</p>}
            {c.internalNote && <p className="pl-internal"><Icon name="Lock" size={12} />{c.internalNote}</p>}
          </> : <p className="mt-hint">Sin registro. Regístrala en "Otro mantenimiento" para medir su vida.</p>}
        </article>;
      })}</div>
    </>}
    {info?.history?.length > 0 && <details className="pl-history"><summary>Historial de reposición ({info.history.length})</summary>
      <div className="pl-table"><table><thead><tr><th>Pieza</th><th>Instalada</th><th>Cambiada</th><th>Duró</th><th>Litros</th><th>Agua de entrada</th></tr></thead><tbody>
        {info.history.map((h, i) => <tr key={i}><td>{h.label}</td><td>{fmtDate(h.installedAt)}</td><td>{fmtDate(h.replacedAt)}</td><td>{h.days} días</td><td>{h.liters.toLocaleString('es-MX')}</td>
          <td>{[h.water.tdsIn != null && `TDS ${h.water.tdsIn}`, h.water.hardnessIn != null && `dureza ${h.water.hardnessIn}`, h.water.chlorineIn != null && `cloro ${h.water.chlorineIn}`].filter(Boolean).join(' · ') || '—'}</td></tr>)}
      </tbody></table></div></details>}
  </Fold>;
}

export default function MachineMaintenance({ machine, isAdmin, request }) {
  const { getToken } = useAuth();
  const fetchBlob = useCallback((path) => managementBlob(path, getToken), [getToken]);
  const [data, setData] = useState(null), [error, setError] = useState('');
  const [tab, setTab] = useState('sanitization');
  const [email, setEmail] = useState(''), [assigning, setAssigning] = useState(false), [assignMsg, setAssignMsg] = useState(null);
  const [media, setMedia] = useState({});
  const [fixedTech, setFixedTech] = useState(false), [savingTech, setSavingTech] = useState(false), [techMsg, setTechMsg] = useState(null);
  const [days, setDays] = useState([]), [savingDays, setSavingDays] = useState(false), [daysMsg, setDaysMsg] = useState(null);
  const base = `/api/maintenance/machines/${encodeURIComponent(machine.id)}`;

  const load = useCallback(async () => {
    try { const result = await request(base); setData(result); setEmail(result.sanitizer?.email || ''); setDays(result.status?.sanitization?.weekdays || []); setFixedTech(Boolean(result.status?.technical?.monthDays?.length)); setError(''); }
    catch (failure) { setError(failure.message); }
  }, [base, request]);
  useEffect(() => { load(); }, [load]);

  const post = (path, payload) => request(`${base}${path}`, { method: 'POST', body: JSON.stringify(payload) }).then((result) => { load(); return result; });
  const assign = async (event) => {
    event.preventDefault(); if (assigning) return;
    setAssigning(true); setAssignMsg(null);
    try { await request(`${base}/sanitizer`, { method: 'PUT', body: JSON.stringify({ email: email.trim() }) }); setAssignMsg({ ok: true, text: email.trim() ? 'Encargado asignado.' : 'Ahora la sanitización la hace el socio.' }); load(); }
    catch (failure) { setAssignMsg({ ok: false, text: failure.message }); } finally { setAssigning(false); }
  };
  const saveDays = async () => {
    if (savingDays) return;
    setSavingDays(true); setDaysMsg(null);
    try { await request(`${base}/schedule`, { method: 'PUT', body: JSON.stringify({ weekdays: days }) }); setDaysMsg({ ok: true, text: days.length ? `Listo: la limpieza toca cada semana el ${weekdaysText(days)}.` : 'Listo: la limpieza toca cada 7 días desde la última.' }); load(); }
    catch (failure) { setDaysMsg({ ok: false, text: failure.message }); } finally { setSavingDays(false); }
  };
  const saveTech = async (value) => {
    if (savingTech) return;
    setSavingTech(true); setTechMsg(null);
    try { await request(`${base}/schedule`, { method: 'PUT', body: JSON.stringify({ technicalMonthDays: value ? ['15', 'L'] : [] }) }); setFixedTech(value); setTechMsg({ ok: true, text: value ? 'Listo: la revisión técnica toca el 15 y el último día de cada mes, con 2 días de margen antes y después.' : 'Listo: la revisión técnica toca cada 15 días desde la última.' }); load(); }
    catch (failure) { setTechMsg({ ok: false, text: failure.message }); } finally { setSavingTech(false); }
  };
  const showMedia = async (record) => {
    if (media[record.id]) { setMedia((current) => ({ ...current, [record.id]: null })); return; }
    try {
      const result = await request(`${base}/records/${encodeURIComponent(record.id)}/media`);
      if (result.report) { openDataUrl(result.report); return; }
      setMedia((current) => ({ ...current, [record.id]: result.items || (result.photos || []).map((src) => ({ src, label: null })) }));
    } catch (failure) { setError(failure.message); }
  };

  if (error && !data) return <p className="m-notice m-error" role="alert">{error} <button onClick={load}>Reintentar</button></p>;
  if (!data) return <div className="m-empty" role="status">Cargando mantenimiento…</div>;
  const { status } = data;
  const level = LEVEL_LABELS[status.sanitization.level] || LEVEL_LABELS.OK;
  // Socio dueño (compró EVA) registra todo el mantenimiento de sus máquinas, igual que el administrador.
  const canRecordFull = isAdmin || Boolean(data?.canRecordFull);
  const tabs = [{ key: 'sanitization', label: 'Sanitización semanal' }, ...(canRecordFull ? [{ key: 'technical', label: 'Revisión técnica' }, { key: 'event', label: 'Mantenimiento suelto' }, { key: 'lab', label: 'Laboratorio' }] : [])];

  return <div className="mt-panel">
    {error && <p className="m-notice m-error" role="alert">{error}</p>}
    <div className="mt-status-grid">
      <StatusCard icon="SprayCan" title="Sanitización semanal" value={status.sanitization.lastAt ? level.label : 'Sin registros'} detail={status.sanitization.lastAt ? `${lateText(status.sanitization.daysLate)} · última ${formatDate(status.sanitization.lastAt)}${status.sanitization.dueAt ? ` · próxima ${nextSanitizationText(status.sanitization)}` : ''}` : 'Registra la primera'} tone={status.sanitization.lastAt ? level.tone : 'neutral'} />
      <StatusCard icon="Wrench" title="Revisión técnica" value={status.technical.lastAt ? formatDate(status.technical.lastAt) : 'Sin registros'} detail={status.technical.dueAt ? `Próxima: ${formatDate(status.technical.dueAt)}${status.technical.windowStartAt ? ` (del ${formatDate(status.technical.windowStartAt)} al ${formatDate(status.technical.windowEndAt)})` : ''}` : null} tone={status.technical.daysLate > 0 ? 'late' : 'neutral'} />
      <StatusCard icon="FlaskConical" title="Laboratorio" value={status.lab.result ? (status.lab.result === 'APTO' ? 'Apto' : 'No apto') : 'Sin registros'} detail={status.lab.lastAt ? `${formatDate(status.lab.lastAt)} · próximo ${formatDate(status.lab.dueAt)}` : null} tone={status.lab.result === 'NO_APTO' || status.lab.daysLate > 0 ? 'late' : status.lab.result ? 'ok' : 'neutral'} />
      <StatusCard icon="ShieldCheck" title="Sello para clientes" value={status.verified ? 'Agua verificada' : 'Oculto'} detail={status.verified ? 'Visible al escanear' : 'Requiere análisis apto vigente y sanitización al día'} tone={status.verified ? 'ok' : 'neutral'} />
    </div>

    <Fold icon="ClipboardPlus" title="Registrar mantenimiento" sub="Sanitización, revisión técnica, cambio de piezas o análisis de laboratorio.">
      <nav className="mt-tabs" aria-label="Registrar mantenimiento">{tabs.map((item) => <button key={item.key} type="button" className={tab === item.key ? 'is-current' : ''} aria-current={tab === item.key ? 'page' : undefined} onClick={() => setTab(item.key)}>{item.label}</button>)}</nav>
      {tab === 'sanitization' && <SanitizationForm key="san" onSubmit={(payload) => post('/sanitization', payload)} />}
      {tab === 'technical' && canRecordFull && <TechnicalForm key="tech" onSubmit={(payload) => post('/technical', payload)} />}
      {tab === 'event' && canRecordFull && <EventForm key="event" onSubmit={(payload) => post('/events', payload)} />}
      {tab === 'lab' && canRecordFull && <LabForm key="lab" onSubmit={(payload) => post('/lab', payload)} />}
    </Fold>
    {canRecordFull && <PartsLife base={base} request={request} reloadKey={data} />}
    <Fold icon="History" title="Bitácora" sub={data.records.length ? `Último: ${(data.records[0].kind === 'EVENT' ? data.records[0].data?.eventLabel : KIND_LABELS[data.records[0].kind]) || ''} · ${formatDate(data.records[0].performedAt)}` : 'Todavía no hay registros.'}>
      {!data.records.length ? <p className="mt-hint">Todavía no hay registros.</p> : <ul className="mt-log">{data.records.map((record) => <li key={record.id}>
        <div><strong>{record.kind === 'EVENT' ? record.data?.eventLabel || KIND_LABELS.EVENT : KIND_LABELS[record.kind] || record.kind}</strong><span>{formatDate(record.performedAt)} · {record.performedBy?.name || record.performedBy?.email || 'Administrador'}</span>
          {record.kind === 'LAB' && <span>Resultado: {record.labResult === 'APTO' ? 'Apto' : 'No apto'}{record.data?.actionTaken ? ` · Acción: ${record.data.actionTaken}` : ''}</span>}
          {record.kind === 'TECHNICAL' && record.data?.tdsOut != null && <span>TDS {record.data.tdsIn} → {record.data.tdsOut} ppm</span>}
          {record.kind === 'TECHNICAL' && record.data?.ph != null && <span>pH {record.data.ph} · cloro libre {record.data.freeChlorine ?? '—'} mg/L</span>}
          {record.kind === 'TECHNICAL' && record.data?.outOfRange?.length > 0 && <span className="mt-out">Fuera de rango: {record.data.outOfRange.map((key) => FIELD_LABELS[key] || key).join(', ')}</span>}
          {record.notes && <span>{record.notes}</span>}</div>
        <button type="button" className="m-button" onClick={() => showMedia(record)}>{record.kind === 'LAB' ? 'Ver reporte' : media[record.id] ? 'Ocultar fotos' : 'Ver fotos'}</button>
        {Array.isArray(media[record.id]) && <div className="mt-log-photos">{media[record.id].length ? media[record.id].map((photo, index) => <figure key={index} className="mt-log-photo"><img src={photo.src} alt={photo.label ? `Evidencia: ${photo.label}` : `Evidencia ${index + 1}`} />{photo.label && <figcaption>{photo.label}{record.data?.[photo.fieldKey] !== undefined && record.data?.[photo.fieldKey] !== null ? `: ${record.data[photo.fieldKey] === true ? 'Sí' : record.data[photo.fieldKey] === false ? 'No' : record.data[photo.fieldKey]}` : ''}</figcaption>}</figure>) : <span>Sin fotos</span>}</div>}
      </li>)}</ul>}
    </Fold>
    <Fold icon="FileDown" title="Bitácoras para COFEPRIS" sub="Mantenimiento, limpieza y análisis de agua en un PDF listo para imprimir o mandar por WhatsApp.">
      <LogbookDownload machine={machine} fetchBlob={fetchBlob} />
    </Fold>
    <Fold icon="CalendarCheck" title="Encargado y calendario" sub={`Sanitiza: ${data.sanitizer ? (data.sanitizer.name || data.sanitizer.email) : 'el socio'}${days.length ? ` · días: ${[[1, 'lun'], [2, 'mar'], [3, 'mié'], [4, 'jue'], [5, 'vie'], [6, 'sáb'], [0, 'dom']].filter(([v]) => days.includes(v)).map(([, l]) => l).join(', ')}` : ''}`}>
      <h3 className="mt-subtitle">Encargado de sanitizar</h3>
      <p className="mt-hint">Por defecto la hace el socio{data.partner ? ` (${data.partner.name || data.partner.email})` : ''}. Puedes asignar a alguien de su equipo: debe estar registrado en la app.</p>
      <form className="mt-assign" onSubmit={assign}><input type="email" placeholder="correo@ejemplo.com" aria-label="Correo del encargado" value={email} onChange={(event) => { setEmail(event.target.value); setAssignMsg(null); }} />
        <button className="m-button m-primary" type="submit" disabled={assigning}>{assigning ? 'Guardando…' : email.trim() ? 'Asignar' : 'Que lo haga el socio'}</button></form>
      <p className="mt-hint">Actual: {data.sanitizer ? `${data.sanitizer.name || ''} ${data.sanitizer.email}`.trim() : 'el socio'}</p>
      {assignMsg && <p className={assignMsg.ok ? 'mt-ok' : 'mt-error'} role="status">{assignMsg.text}</p>}
      <h3 className="mt-subtitle">Días de limpieza</h3>
      <p className="mt-hint">Elige los días de la semana en que puede hacerla. Toca el primero de esos días y no se marca atrasada hasta que pasen todos. Sin días marcados, toca cada 7 días desde la última.</p>
      <div className="st-meter-toggle mt-weekdays" role="group" aria-label="Días de limpieza">{[[1, 'Lun'], [2, 'Mar'], [3, 'Mié'], [4, 'Jue'], [5, 'Vie'], [6, 'Sáb'], [0, 'Dom']].map(([value, label]) => <button key={value} type="button" aria-pressed={days.includes(value)} className={days.includes(value) ? 'is-current' : ''} onClick={() => { setDays((current) => current.includes(value) ? current.filter((day) => day !== value) : [...current, value].sort()); setDaysMsg(null); }}>{label}</button>)}</div>
      <div className="qj-actions"><button type="button" className="m-button m-primary" onClick={saveDays} disabled={savingDays}>{savingDays ? 'Guardando…' : 'Guardar días'}</button></div>
      {daysMsg && <p className={daysMsg.ok ? 'mt-ok' : 'mt-error'} role="status">{daysMsg.text}</p>}
      {canRecordFull && <>
        <h3 className="mt-subtitle">Fechas de la revisión técnica</h3>
        <div className="st-meter-toggle mt-weekdays" role="radiogroup" aria-label="Fechas de la revisión técnica">
          <button type="button" role="radio" aria-checked={fixedTech} className={fixedTech ? 'is-current' : ''} onClick={() => saveTech(true)} disabled={savingTech}>El 15 y fin de mes (±2 días)</button>
          <button type="button" role="radio" aria-checked={!fixedTech} className={!fixedTech ? 'is-current' : ''} onClick={() => saveTech(false)} disabled={savingTech}>Cada 15 días</button>
        </div>
        {techMsg && <p className={techMsg.ok ? 'mt-ok' : 'mt-error'} role="status">{techMsg.text}</p>}
      </>}
    </Fold>
  </div>;
}

// Resumen de alertas para la lista de máquinas.
export function MaintenanceAlerts({ request, onOpen }) {
  const [items, setItems] = useState([]);
  useEffect(() => {
    let cancelled = false;
    request('/api/maintenance/overview').then((data) => { if (!cancelled) setItems(data.items || []); }).catch(() => {});
    return () => { cancelled = true; };
  }, [request]);
  const late = items.filter((item) => item.sanitization?.lastAt && ['DUE', 'LATE', 'CRITICAL'].includes(item.sanitization.level));
  const labLate = items.filter((item) => item.lab?.lastAt && (item.lab.daysLate > 0 || item.lab.result === 'NO_APTO'));
  if (!late.length && !labLate.length) return null;
  return <div className="mt-alerts" role="status">
    {late.map((item) => <button key={`s-${item.machineId}`} type="button" className={`mt-alert mt-tone-${LEVEL_LABELS[item.sanitization.level].tone}`} onClick={() => onOpen(item.machineId)}>
      <Icon name={item.sanitization.level === 'CRITICAL' ? 'TriangleAlert' : 'Bell'} size={17} />
      <span><strong>{item.name || item.machineId}:</strong> sanitización {lateText(item.sanitization.daysLate).toLowerCase()}{item.sanitizer ? ` · encargado ${item.sanitizer.name || item.sanitizer.email}` : ''}</span>
    </button>)}
    {labLate.map((item) => <button key={`l-${item.machineId}`} type="button" className="mt-alert mt-tone-late" onClick={() => onOpen(item.machineId)}>
      <Icon name="FlaskConical" size={17} /><span><strong>{item.name || item.machineId}:</strong> {item.lab.result === 'NO_APTO' ? 'último análisis no apto' : 'toca análisis de laboratorio'}</span>
    </button>)}
  </div>;
}
