// Application data is isolated by verified account. Supabase's own auth storage is untouched.
let accountId: string | null = null;
let accountRole: string | null = null;
let revision = 0;
const GLOBAL_KEYS = new Set(["siggy_v45_cloud_credentials", "siggy_v45_theme", "siggy_gemini_config_revision"]);
export function setAccountScope(id: string | null, role: string | null = null) {
  if (accountId !== id || accountRole !== role) revision++;
  accountId = id; accountRole = role;
}
export function getAccountScope(): string { if (!accountId) throw new Error("Inicia sesión antes de acceder a los datos del navegador."); return accountId; }
export function getAccountStorageScope(): string { return `${getAccountScope()}:${accountRole}`; }
export function captureAccountGuard(): () => void {
  const expected = revision; getAccountScope();
  return () => { if (!accountId || revision !== expected) throw new Error("La sesión cambió durante la operación. Vuelve a intentarlo desde tu cuenta actual."); };
}
const scopedKey = (key: string) => GLOBAL_KEYS.has(key) ? key : `siggy_account:${getAccountStorageScope()}:${key}`;
export const appStorage = {
  getItem(key: string): string | null { if (!accountId && !GLOBAL_KEYS.has(key)) return null; return localStorage.getItem(scopedKey(key)); },
  setItem(key: string, value: string): void { if (accountId || GLOBAL_KEYS.has(key)) localStorage.setItem(scopedKey(key), value); },
  removeItem(key: string): void { if (accountId || GLOBAL_KEYS.has(key)) localStorage.removeItem(scopedKey(key)); },
  keys(): string[] { if (!accountId) return []; const prefix = `siggy_account:${getAccountStorageScope()}:`; return Object.keys(localStorage).filter(key => key.startsWith(prefix)).map(key => key.slice(prefix.length)); },
};
