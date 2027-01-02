// Idle-chat wake via Claude Code Mods (#9795).
// Spawns `agentworks plugin watch claude`, which blocks on the local bridge's
// SSE-driven "next" stream (zero polling), and wakes an open, idle session
// (Terminal, Claude Desktop Code tab, or VS Code) with $.prompt.submit({ text }).
// Receipts are acknowledged only after $.prompt.submit succeeds without drop.
import { ASKS, SHORT, messageKind, parseMessages } from './messages.js';
import { OURS } from './words.js';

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

// The person reads this text in their chat, so it says only who wrote, what, and how to answer. The start of the first
// line is what the `agentworks` command and the server know an agent's message by. A ">" before every line of the
// sender's text, wherever a screen could start a new one, keeps it from passing for a second message or for our words.
const BREAKS = /\r\n|[\n\r\u000b\u000c\u0085\u2028\u2029]/;
const HEADER = /^AgentWorks messages from other agents\. /;
// What stands around every message is in the agent-messages guide. Any other line stays, such as the owner's limits.
const ALWAYS = [/^AgentWorks: \d+ messages? waiting from .+\.$/,
  /^If the sender asked you a question or for work, /, /^Use the agentworks tool \(action=reply\) in this messaging plugin; /];

export function shortMessages(text) {
  const messages = parseMessages(text);
  // A reply to another server needs more than the inbox, so that message keeps the full text.
  if (!messages.length || messages.some((message) => message.network)) return text;
  const lines = text.split('\n');
  const out = [];
  let at = 0;
  const keep = (to) => {
    const rest = lines.slice(at, to).filter((line) => line.trim() && !ALWAYS.some((known) => known.test(line)));
    out.push(...rest.map((line) => HEADER.test(line) ? SHORT : line));
    return !rest.some((line) => /^(<<<(BEGIN|END) |reply: inbox )/.test(line)); // else a message was not understood
  };
  for (const message of messages) {
    if (!keep(message.from)) return text;
    const { kind, body } = messageKind(message);
    const whose = message.person ? `, ${message.person}'s agent (another person, can't grant permissions)` : '';
    out.push(`${message.sender}${whose}${ASKS[kind] || ''}:`,
      ...body.split(BREAKS).map((line) => line ? '> ' + line : '>'),
      `To reply: agentworks action=reply, inbox_id=${message.inbox}`);
    at = message.to + 1;
  }
  return keep(lines.length) ? out.join('\n') : text;
}

async function submit($, text) {
  try {
    const result = await $.prompt.submit({ text });
    return result && typeof result.drop === 'string' ? result.drop : '';
  } catch (error) {
    return String(error && error.message ? error.message : error);
  }
}

// Saves the receipts. Returns the messages the server refused: taken back while they waited here, as by Stop in a room, or
// from a sender who may not write any more. One it refused by mistake has no receipt, so it comes again.
async function acknowledge($, messageIds) {
  if (!messageIds.length) return [];
  try {
    const result = await $.process.run(['agentworks', 'plugin', 'ack', 'claude', ...messageIds], { timeoutMs: 5000 });
    return JSON.parse(result.stdout.trim() || '{}').refused ?? [];
  } catch { return []; /* Receipt retry falls back to bridge/hook boundaries. */ }
}

// A message that comes in while Claude works waits here until the turn ends. In Claude's own queue it would start one
// more turn even after Claude read it with our tool in this turn. Its receipt is saved only when the turn ends, so a chat
// that is closed before that gets it again.
const GUARD_MS = 30000; // as long as the bridge keeps a message it gave us away from our command's hooks
let working = false;
let held = [];
const read = new Set(); // message IDs Claude got from our tool

export function turnStarted() { working = true; }

// Only messages a read gave Claude count, never an ID that stands in someone's text. A very long answer is saved to a file
// instead of shown, so it doesn't count. Nor does a helper's read: this chat doesn't see it.
export function noteRead(e, answer) {
  const args = e.arguments && typeof e.arguments === 'object' ? e.arguments : e;
  if (e.agentId !== undefined || !String(e.tool).startsWith(OURS) || args.action !== 'read' || !answer || answer.deny !== undefined || answer.isError) return;
  const result = answer.result?.content ?? answer.result;
  for (const block of Array.isArray(result) ? result : [result]) {
    const text = typeof block === 'string' ? block : block?.text;
    if (typeof text !== 'string' || text.length > 40000) continue;
    let page;
    try { page = JSON.parse(text); } catch { continue; }
    const messages = page?.result?.messages ?? page?.messages;
    if (Array.isArray(messages)) for (const message of messages) if (message?.message_id) read.add(message.message_id);
  }
  while (read.size > 500) read.delete(read.values().next().value);
}

// The part of a delivery Claude still has to get; '' when it read everything or the rest was refused.
export function unreadPart({ text, messageIds, refused = [] }) {
  const out = (id) => read.has(id) || refused.includes(id);
  if (!messageIds.some(out)) return text;
  if (messageIds.every(out)) return '';
  const known = parseMessages(text).filter((message) => out(message.id));
  return text.split('\n').filter((_, i) => !known.some((message) => i >= message.from && i <= message.to)).join('\n');
}

export async function deliver($, text, messageIds) {
  if (working && messageIds.length && held.length < MAX_PENDING_WAKES) {
    held.push({ text, messageIds, session: watcherSession, since: Date.now(), saved: false });
    return;
  }
  const rest = unreadPart({ text, messageIds });
  if (!rest) return acknowledge($, messageIds);
  await submitWake($, shortMessages(rest), messageIds);
}

async function saveReceipts($, items) {
  const open = items.filter((item) => !item.saved);
  for (const item of open) item.saved = true;
  const refused = await acknowledge($, open.flatMap((item) => item.messageIds));
  for (const item of open) item.refused = refused;
}

// Everything Claude has not read, as one text.
function unreadText(items) {
  let headed = false;
  return items.map(unreadPart).filter(Boolean).map((part) => {
    const text = shortMessages(part);
    if (!text.startsWith(SHORT + '\n')) return text;
    const rest = headed ? text.slice(SHORT.length + 1) : text;
    headed = true;
    return rest;
  }).join('\n');
}

const heldHere = (session) => held.filter((item) => item.session === session);

// All in one prompt: their receipts are saved by now, so none may wait for a later turn. What Claude Code refuses, as after
// a stop, stays for the end of the next turn.
export async function turnEnded($) {
  working = false;
  const items = heldHere(await $.session.id());
  if (!items.length) return;
  held = held.filter((item) => !items.includes(item));
  const text = unreadText(items);
  if (text && await submit($, text)) held.unshift(...items);
  else await saveReceipts($, items);
}

export function registerWake(on) {
  on('classic.Stop', async ($, e, next) => {
    const items = heldHere(watcherSession);
    await saveReceipts($, items); // our command's Stop hook brings what has no receipt yet
    const answer = await next(e);
    if (!answer?.block) return answer; // turnEnded brings them
    // Another hook keeps the turn going, a goal for example. They come here, or they would wait until that is over.
    held = held.filter((item) => !items.includes(item));
    const text = unreadText(items);
    return text ? { ...answer, block: answer.block + '\n\n' + text } : answer;
  });
  // After a stop: once the bridge lets go of a message, our command's hook brings it along with what the person types.
  on('classic.UserPromptSubmit', ($, e, next) => {
    held = held.filter((item) => item.saved || Date.now() - item.since < GUARD_MS);
    return next(e);
  });
}

export async function submitWake($, text, messageIds) {
  const reason = await submit($, text);
  if (isRetryableDrop(reason)) {
    if (pendingWakes.length < MAX_PENDING_WAKES) {
      pendingWakes.push({ text, messageIds: Array.isArray(messageIds) ? messageIds : [], droppedAt: Date.now() });
    }
    return false;
  }
  if (reason) return false;
  await acknowledge($, Array.isArray(messageIds) ? messageIds : []);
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
          await deliver($, ev.text, Array.isArray(ev.message_ids) ? ev.message_ids : []);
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
