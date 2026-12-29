// La tarjeta de la máquina cancela sola el proceso tras ~90 s sin actividad y regresa al inicio.
// Esta pantalla hace lo mismo un poco antes (85 s): si no hubo cambio de etapa ni acción del cliente,
// lo regresa al inicio para que empiece de nuevo. También revisa al volver a la app (celular bloqueado).
import React from 'react';

export const INACTIVITY_EXIT_MS = 85 * 1000;

export default function useInactivityExit({ stageCode, enabled, onExpire }) {
  const lastActivityRef = React.useRef(Date.now());
  const expiredRef = React.useRef(false);
  const onExpireRef = React.useRef(onExpire);
  onExpireRef.current = onExpire;

  React.useEffect(() => { lastActivityRef.current = Date.now(); }, [stageCode]);

  const touch = React.useCallback(() => { lastActivityRef.current = Date.now(); }, []);

  React.useEffect(() => {
    if (!enabled) return undefined;
    const check = () => {
      if (expiredRef.current) return;
      if (Date.now() - lastActivityRef.current < INACTIVITY_EXIT_MS) return;
      expiredRef.current = true;
      onExpireRef.current?.();
    };
    const onVisible = () => { if (document.visibilityState === 'visible') check(); };
    const timer = window.setInterval(check, 1000);
    document.addEventListener('visibilitychange', onVisible);
    window.addEventListener('focus', check);
    window.addEventListener('pageshow', check);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', onVisible);
      window.removeEventListener('focus', check);
      window.removeEventListener('pageshow', check);
    };
  }, [enabled]);

  return touch;
}
