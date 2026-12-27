// Avisos del panel: notificaciones al celular (Web Push) y alarma sonora en el panel abierto.

export function pushSupported() {
  return typeof window !== 'undefined' && 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
}

// iPhone/iPad solo reciben notificaciones si la app está agregada a la pantalla de inicio.
export function needsHomeScreen() {
  if (typeof navigator === 'undefined') return false;
  const ios = /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  const standalone = window.matchMedia?.('(display-mode: standalone)').matches || navigator.standalone === true;
  return ios && !standalone;
}

function base64ToBytes(base64) {
  const padded = `${base64}${'='.repeat((4 - (base64.length % 4)) % 4)}`.replace(/-/g, '+').replace(/_/g, '/');
  const raw = atob(padded);
  return Uint8Array.from(raw, (char) => char.charCodeAt(0));
}

async function registration() {
  const existing = await navigator.serviceWorker.getRegistration('/');
  return existing || navigator.serviceWorker.register('/sw.js');
}

export async function currentPushState() {
  if (!pushSupported()) return 'unsupported';
  if (Notification.permission === 'denied') return 'denied';
  const reg = await registration();
  const sub = await reg.pushManager.getSubscription();
  return sub && Notification.permission === 'granted' ? 'active' : 'inactive';
}

// Pide permiso, se suscribe y guarda la suscripción en el servidor.
export async function enablePush(request) {
  if (!pushSupported()) throw new Error('Este navegador no permite notificaciones.');
  const permission = await Notification.requestPermission();
  if (permission !== 'granted') throw new Error('No diste permiso de notificaciones. Actívalo en los ajustes del navegador para esta página.');
  const { publicKey } = await request('/api/alerts/push/public-key');
  const reg = await registration();
  await navigator.serviceWorker.ready;
  let sub = await reg.pushManager.getSubscription();
  if (!sub) sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: base64ToBytes(publicKey) });
  await request('/api/alerts/push/subscribe', { method: 'POST', body: JSON.stringify({ subscription: sub.toJSON() }) });
  return 'active';
}

export async function disablePush(request) {
  if (!pushSupported()) return 'unsupported';
  const reg = await registration();
  const sub = await reg.pushManager.getSubscription();
  if (sub) {
    await request('/api/alerts/push/unsubscribe', { method: 'POST', body: JSON.stringify({ endpoint: sub.endpoint }) }).catch(() => {});
    await sub.unsubscribe().catch(() => {});
  }
  return 'inactive';
}

// Alarma tipo sirena (~3 s) con Web Audio; no necesita archivo de sonido.
let audioContext = null;
export function playAlarm() {
  try {
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return;
    audioContext = audioContext || new AudioCtx();
    if (audioContext.state === 'suspended') audioContext.resume().catch(() => {});
    const now = audioContext.currentTime;
    const gain = audioContext.createGain();
    gain.gain.setValueAtTime(0.0001, now);
    gain.connect(audioContext.destination);
    for (let i = 0; i < 6; i += 1) {
      const start = now + i * 0.5;
      const osc = audioContext.createOscillator();
      osc.type = 'square';
      osc.frequency.setValueAtTime(i % 2 ? 660 : 990, start);
      osc.connect(gain);
      gain.gain.setValueAtTime(0.25, start);
      gain.gain.setValueAtTime(0.0001, start + 0.4);
      osc.start(start);
      osc.stop(start + 0.42);
    }
  } catch { /* sin sonido si el navegador no lo permite */ }
  try { navigator.vibrate?.([400, 150, 400, 150, 800]); } catch { /* sin vibración */ }
}
