import NetInfo from '@react-native-community/netinfo';
import { create } from 'zustand';
import { API_BASE_URL } from '../constants';

/**
 * Whether the app can reach the FP Register server right now.
 *
 * A phone can be "connected" and still not reach the server: mobile data with no bundle left,
 * a Wi-Fi network that needs a sign-in page, a server that is down. So the app counts itself
 * online only while its own requests get an answer (`serverReachable`, reported by the API
 * client). The phone's connection (`deviceOnline`, from NetInfo) is the fast signal for going
 * offline, and the cue to try the server again when it comes back.
 */
interface NetworkState {
  deviceOnline: boolean;
  serverReachable: boolean;
}

export const useNetwork = create<NetworkState>(() => ({ deviceOnline: true, serverReachable: true }));

export function isOnline(): boolean {
  const s = useNetwork.getState();
  return s.deviceOnline && s.serverReachable;
}

export function useIsOnline(): boolean {
  return useNetwork((s) => s.deviceOnline && s.serverReachable);
}

type Listener = () => void;
const reconnectListeners = new Set<Listener>();

/** Runs `fn` each time the app goes from offline to online. Returns the unsubscribe. */
export function onReconnect(fn: Listener): () => void {
  reconnectListeners.add(fn);
  return () => {
    reconnectListeners.delete(fn);
  };
}

function update(next: Partial<NetworkState>) {
  const before = isOnline();
  useNetwork.setState(next);
  if (!before && isOnline()) reconnectListeners.forEach((fn) => fn());
  schedulePing();
}

/** A request got an answer (any status): the server can be reached. */
export function reportServerReached() {
  if (!useNetwork.getState().serverReachable) update({ serverReachable: true });
}

/** A request got no answer (no connection, timed out, or the proxy says the app is down). */
export function reportServerUnreachable() {
  if (useNetwork.getState().serverReachable) update({ serverReachable: false });
}

const PING_EVERY_MS = 20000;
const PING_TIMEOUT_MS = 8000;
let pingTimer: ReturnType<typeof setTimeout> | null = null;
let watching = false;

/** While the phone has a connection but the server has stopped answering, ask it again every 20 s. */
function schedulePing() {
  const { deviceOnline, serverReachable } = useNetwork.getState();
  if (!(watching && deviceOnline && !serverReachable)) {
    if (pingTimer) clearTimeout(pingTimer);
    pingTimer = null;
    return;
  }
  if (pingTimer) return;
  pingTimer = setTimeout(async () => {
    pingTimer = null;
    await pingServer();
    schedulePing();
  }, PING_EVERY_MS);
}

/** One request to the server's health check. Any answer at all means it can be reached. */
export async function pingServer(): Promise<boolean> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), PING_TIMEOUT_MS);
  try {
    await fetch(`${API_BASE_URL}/health?t=${Date.now()}`, { method: 'GET', signal: ctrl.signal });
    reportServerReached();
    return true;
  } catch {
    reportServerUnreachable();
    return false;
  } finally {
    clearTimeout(timer);
  }
}

let unsubscribe: (() => void) | null = null;

export function startNetworkWatch() {
  if (watching) return;
  watching = true;
  unsubscribe = NetInfo.addEventListener((state) => {
    // isInternetReachable is not used: it checks a public website, and a server on the
    // facility's own network can be reachable when the wider internet is not
    const deviceOnline = state.isConnected !== false;
    const s = useNetwork.getState();
    if (deviceOnline === s.deviceOnline) return;
    update({ deviceOnline });
    // A connection that came back is worth a fresh try at the server straight away
    if (deviceOnline && !s.serverReachable) pingServer();
  });
  schedulePing();
}

export function stopNetworkWatch() {
  watching = false;
  unsubscribe?.();
  unsubscribe = null;
  schedulePing();
}
