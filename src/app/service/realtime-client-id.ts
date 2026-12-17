// A duplicated tab inherits sessionStorage. Each running document needs its
// own id, shared only by its HTTP interceptor and its socket.
const clientId = typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
  ? crypto.randomUUID()
  : `mv-${Date.now()}-${Math.random().toString(36).slice(2)}`;

export function getRealtimeClientId(): string { return clientId; }
