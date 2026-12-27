import { useEffect, useState } from 'react';

export interface CameraDiagnostic {
  secure: boolean;
  api: boolean;
  permission: string;
  host: string;
}

export function useCameraDiagnostic(): CameraDiagnostic | null {
  const [diag, setDiag] = useState<CameraDiagnostic | null>(null);

  useEffect(() => {
    let alive = true;
    const g = globalThis as { isSecureContext?: boolean };
    const protocol = typeof location !== 'undefined' ? location.protocol : '';
    const host = typeof location !== 'undefined' ? location.hostname : '';
    const secure = typeof g.isSecureContext === 'boolean'
      ? g.isSecureContext
      : (protocol === 'https:' || host === 'localhost' || host === '127.0.0.1' || host === '[::1]');
    const hasApi = typeof navigator !== 'undefined' && !!navigator.mediaDevices?.getUserMedia;
    setDiag({ secure, api: hasApi, permission: hasApi ? 'unknown' : 'unavailable', host });
    if (hasApi && navigator.permissions?.query) {
      navigator.permissions.query({ name: 'camera' as PermissionName })
        .then((p) => { if (alive) setDiag((d) => d && { ...d, permission: p.state }); })
        .catch(() => {});
    }
    return () => { alive = false; };
  }, []);

  return diag;
}
