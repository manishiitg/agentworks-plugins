// Idle-chat wake via Claude Code Mods (#9795).
// Spawns `agentworks plugin watch claude`, which blocks on the local bridge's
// SSE-driven "next" stream (zero polling), and wakes an open, idle session
// (Terminal, Claude Desktop Code tab, or VS Code) with $.prompt.submit({ text }).
// Receipts are acknowledged only after $.prompt.submit succeeds without drop.
const MAX_PENDING_WAKES = 20;
const PENDING_TTL_MS = 25000;

let watcherGen = 0;
let watcherSession = '';
let watcherRunning = false;
let activeTimer = null;
let activeStream = null;
let pendingWakes = [];

function isRetryableDrop(reason) {
  return reason.includes('the session was stopped and nobody has sent input since') ||
    reason.includes('was removed from the queue before it ran');
}

export async function submitWake($, text, messageIds) {
  let reason = '';
  try {
    const result = await $.prompt.submit({ text });
    reason = result && typeof result.drop === 'string' ? result.drop : '';
  } catch (error) {
    reason = String(error && error.message ? error.message : error);
  }
  if (isRetryableDrop(reason)) {
    if (pendingWakes.length < MAX_PENDING_WAKES) {
      pendingWakes.push({ text, messageIds: Array.isArray(messageIds) ? messageIds : [], droppedAt: Date.now() });
    }
    return false;
  }
  if (reason) return false;
  if (Array.isArray(messageIds) && messageIds.length > 0) {
    try {
      await $.process.run(['agentworks', 'plugin', 'ack', 'claude', ...messageIds], { timeoutMs: 5000 });
    } catch { /* Receipt retry falls back to bridge/hook boundaries. */ }
  }
  return true;
}

export function retryPendingWakes($) {
  if (!pendingWakes.length) return;
  const now = Date.now();
  const batch = pendingWakes;
  pendingWakes = [];
  for (const item of batch) {
    // Past the bridge's 30s handoff guard, UserPromptSubmit/Stop hooks own redelivery.
    if (now - item.droppedAt >= PENDING_TTL_MS) continue;
    // Unawaited: turn.complete must return before the submitted turn can start.
    void submitWake($, item.text, item.messageIds);
  }
}

export function stopWakeWatcher() {
  ++watcherGen;
  watcherRunning = false;
  watcherSession = '';
  if (activeTimer) {
    try { activeTimer.cancel(); } catch { /* ignore */ }
    activeTimer = null;
  }
  if (activeStream) {
    const stream = activeStream;
    activeStream = null;
    try { void stream.return?.(); } catch { /* ignore */ }
  }
}

async function runWakeWatcher($, session, gen) {
  if (gen !== watcherGen) return;
  let detached = false;
  let deliveredAny = false;
  try {
    if (await $.env.get('AGENTWORKS_MANAGED_CLAUDE') === '1') {
      if (gen === watcherGen) watcherRunning = false;
      return;
    }
    const stream = $.process.spawn({ argv: ['agentworks', 'plugin', 'watch', 'claude'] });
    activeStream = stream;
    let buf = '';
    for await (const chunk of stream) {
      if (gen !== watcherGen) break;
      if (!chunk || chunk.stream !== 'stdout' || typeof chunk.text !== 'string') continue;
      buf += chunk.text;
      let nl;
      while ((nl = buf.indexOf('\n')) !== -1) {
        const line = buf.slice(0, nl).trim();
        buf = buf.slice(nl + 1);
        if (!line) continue;
        let ev;
        try { ev = JSON.parse(line); } catch { continue; }
        if (ev && ev.attached === false) {
          detached = true;
          break;
        }
        if (ev && typeof ev.text === 'string' && ev.text) {
          deliveredAny = true;
          await submitWake($, ev.text, Array.isArray(ev.message_ids) ? ev.message_ids : []);
        }
      }
      if (detached || gen !== watcherGen) break;
    }
    if (activeStream === stream) activeStream = null;
    try { await stream.return?.(); } catch { /* ignore */ }
  } catch {
    activeStream = null;
    if (gen === watcherGen) watcherRunning = false;
    return;
  }
  if (gen !== watcherGen) return;
  watcherRunning = false;
  // Respawn only if an active watcher exited unexpectedly (e.g. CLI upgrade); unattached chats stay quiet.
  if (!detached && deliveredAny && watcherSession === session) {
    try {
      activeTimer = $.clock.after(5000, () => {
        activeTimer = null;
        if (gen !== watcherGen || watcherRunning) return;
        watcherRunning = true;
        void runWakeWatcher($, session, gen);
      });
    } catch { /* ignore */ }
  }
}

export async function ensureWakeWatcher($) {
  try {
    if (await $.env.get('AGENTWORKS_MANAGED_CLAUDE') === '1') return;
    const session = await $.session.id();
    if (!session) return;
    if (watcherRunning && watcherSession === session) return;
    if (watcherSession && watcherSession !== session) stopWakeWatcher();
    const gen = ++watcherGen;
    watcherSession = session;
    watcherRunning = true;
    activeTimer = $.clock.after(50, () => {
      activeTimer = null;
      void runWakeWatcher($, session, gen);
    });
  } catch {
    watcherRunning = false;
  }
}
