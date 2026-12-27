import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '@clerk/react';
import Icon from '../../../components/AppIcon';

const API = import.meta.env.VITE_API_URL;
const CLERK_JWT_TEMPLATE = 'aquaqr-api';
const ACTIVE_WATER_MACHINE_KEY = 'agua24.activeWaterMachine';

// Venta de mostrador: solo para el socio anfitrión y solo en su máquina. Hace lo mismo que
// escanear el QR (prepara la máquina y abre la elección de litros), sin escanear.
// El botón de escanear sigue igual para todos.
export default function HostCounterButton() {
  const navigate = useNavigate();
  const { getToken, userId } = useAuth();
  const [machine, setMachine] = useState(null);
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    let alive = true;
    (async () => {
      try {
        const token = await getToken({ template: CLERK_JWT_TEMPLATE });
        if (!token) return;
        const res = await fetch(`${API}/api/dispense/host-machine`, { headers: { Authorization: `Bearer ${token}` } });
        const data = await res.json().catch(() => ({}));
        if (alive && res.ok && data?.machine?.id) setMachine(data.machine);
      } catch { /* sin botón si falla */ }
    })();
    return () => { alive = false; };
  }, [getToken, userId]);

  if (!machine) return null;

  const start = async () => {
    if (busy) return;
    setBusy(true); setError('');
    try {
      const token = await getToken({ template: CLERK_JWT_TEMPLATE });
      if (!token) throw new Error('Vuelve a iniciar sesión');
      const machineLocation = machine.location || machine.name || 'Mostrador';
      const res = await fetch(`${API}/api/dispense/demo/control`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ action: 'qr_inicio', machineId: machine.id, machineLocation, hardwareId: machine.hardwareId }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.status === 423 || data?.error === 'MACHINE_BUSY') throw new Error('La máquina está en uso por otro cliente. Espera a que termine.');
      if (data?.reconnecting || data?.error === 'WATERSERVER_RECONNECTING') throw new Error('La máquina se está reconectando. Intenta de nuevo en unos segundos.');
      if (!res.ok) throw new Error(data?.message || data?.error || 'No se pudo preparar la máquina');
      window.sessionStorage.setItem(ACTIVE_WATER_MACHINE_KEY, JSON.stringify({ machineId: machine.id, machineLocation, hardwareId: machine.hardwareId, at: Date.now() }));
      navigate('/water/choose', {
        replace: false,
        state: { machineId: machine.id, machineLocation, hardwareId: machine.hardwareId, fromScanner: true, fromCounter: true, qrInicioSent: true, qrInicioSentAt: Date.now() },
      });
    } catch (failure) {
      setError(failure.message);
      setBusy(false);
    }
  };

  return (
    <div className="mb-3 rounded-2xl border border-emerald-200 bg-emerald-50 p-3 shadow-sm">
      {!confirming ? (
        <button type="button" onClick={() => { setConfirming(true); setError(''); }}
          className="flex w-full items-center gap-3 rounded-xl bg-[#1E3F7A] px-4 py-3 text-left text-white transition-colors hover:bg-[#17325f]">
          <Icon name="Store" size={22} className="shrink-0" />
          <span className="min-w-0 flex-1">
            <span className="block text-sm font-bold">Despachar desde mostrador</span>
            <span className="block truncate text-xs text-sky-100">{machine.name || machine.id} · sin escanear el QR</span>
          </span>
          <Icon name="ArrowRight" size={18} className="shrink-0" />
        </button>
      ) : (
        <div>
          <p className="text-sm font-bold text-slate-900">¿El garrafón ya está en su lugar en la máquina?</p>
          <p className="mt-1 text-xs text-slate-600">Se cobra de tu saldo y cuenta como venta de mostrador.</p>
          <div className="mt-3 flex gap-2">
            <button type="button" onClick={() => setConfirming(false)} disabled={busy}
              className="flex-1 rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-sm font-semibold text-slate-700">Cancelar</button>
            <button type="button" onClick={start} disabled={busy}
              className="flex-1 rounded-xl bg-emerald-600 px-3 py-2.5 text-sm font-bold text-white disabled:opacity-60">{busy ? 'Preparando…' : 'Sí, despachar'}</button>
          </div>
        </div>
      )}
      {error && <p role="alert" className="mt-2 text-xs font-semibold text-red-700">{error}</p>}
    </div>
  );
}
