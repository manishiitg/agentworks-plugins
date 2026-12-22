// #3357, #9972 The AgentWorks side pane. It shows what the AgentWorks app returns for this exact attached session
// (agentworks plugin team-pane). One rule: pressing a name starts Claude's message box with it ("Ask <name>: ",
// "/<skill> ", "Use <app> …"); nothing is sent until the person presses Enter. Four parts: Set up once (sign-ins, what
// the Team recommends, skills with scripts; gone when empty), Ask, Skills (with Share a skill), Apps and keys.
// Refreshes at session start, turn end and on Refresh; on a timer only while a sign-in it started is being finished.
const PANE = 'agentworks-team';
let open = false;
let busy = false;
let data = null; // the last good JSON line, or { failed: true } when no read has worked yet
let readAt = 0;
let stale = false; // the last refresh failed, so the list on screen is an older one
let revision = 0;
let joiningId = '';
// Joining a project is the pane's one action that changes sharing, so a press only counts on the screen it was drawn
// for, and only once that screen has been still for a moment: a click that lands while the pane is switching views
// (Refresh, a new read) must not join whichever project row moved under the pointer (owner, 21 Dec).
const JOIN_SETTLE_MS = 800;
let screenKey = '';
let screenAt = 0;
let joinError = '';

async function joinProject($, p, drawnFor) {
  if (!p || joiningId) return;
  const target = p.id || p.name;
  if (!target) return;
  if (drawnFor !== screenKey || Date.now() - screenAt < JOIN_SETTLE_MS) return; // a stale press from a screen being replaced
  joiningId = target;
  joinError = '';
  $.ui.invalidate('ui.render');
  const r = await readPane($, ['--join', target], 18000);
  joiningId = '';
  if (r && r.joined) {
    await refreshTeam($);
    return;
  }
  joinError = clean((r && r.error) || 'Couldn’t connect this chat to ' + (p.name || 'that project') + '.', 220);
  $.ui.invalidate('ui.render');
}

// quiet: a check nobody asked for, so the button doesn't flicker.
export async function refreshTeam($, quiet) {
  if (!open) return;
  const request = ++revision;
  if (!quiet) {
    busy = true;
    if (connectNote && connectNote.done) connectNote = null;
    $.ui.invalidate('ui.render');
  }
  const next = await readPane($, []);
  if (request !== revision) return;
  // A slow server or a deploy restart keeps the last good list and says so; it never wipes the pane.
  stale = !!next.failed && !!data && !data.failed;
  if (!stale) {
    data = next;
    readAt = Date.now();
  }
  busy = false;
  $.ui.invalidate('ui.render');
}

// The server finishes a sign-in only for the person who started it, so the browser must be signed in to AgentWorks; it
// waits 5 minutes for the sign-in (oauth_routes.go).
const PASTE_HINT = 'Paste it within 5 minutes into a browser where you’re signed in to AgentWorks and finish signing in. This pane updates by itself.';

async function readPane($, extra, timeoutMs) {
  try {
    const result = await $.process.run(['agentworks', 'plugin', 'team-pane', 'claude', ...extra], { timeoutMs: timeoutMs || (extra.length ? 20000 : 6000) });
    const line = result.exitCode === 0 ? result.stdout.trim() : '';
    if (line.startsWith('{') && line.length < 512 * 1024) return JSON.parse(line);
  } catch { /* shown as "couldn't reach the app" */ }
  return { failed: true };
}

// Sign-in: which app is being asked for a link ({ title, copy }) and what came of the last one ({ title, text, ok }).
let connecting = null;
let connectNote = null;
// The sign-in being finished in a browser: { title, until }. The pane looks for it until then (the link's own 5 minutes),
// so nobody has to press Refresh or guess (owner, 22 Dec).
let waiting = null;
const SIGN_IN_CHECK_MS = 6000;
const SIGN_IN_WAIT_MS = 5 * 60000;

const appReady = k => k.state === 'done' || k.state === 'available';

function waitForSignIn($, title) {
  const mine = waiting = { title, until: Date.now() + SIGN_IN_WAIT_MS };
  const next = () => { try { $.clock.after(SIGN_IN_CHECK_MS, check); } catch { waiting = null; } };
  const check = async () => {
    if (waiting !== mine) return;
    if (!open) { waiting = null; return; } // opening the pane again reads everything
    await refreshTeam($, true);
    if (waiting !== mine) return;
    const app = ((data && data.kit) || []).find(k => k.kind === 'connect_app' && k.title === title && appReady(k));
    if (app) {
      waiting = null;
      connectNote = { title, text: clean(title, 80) + ' is connected.', ok: true, done: true };
    } else if (Date.now() >= mine.until) {
      waiting = null;
      connectNote = { title, text: 'The sign-in wasn’t finished in time. Press Connect or Copy link for a new one.', ok: false };
    } else return next();
    $.ui.invalidate('ui.render');
  };
  next();
}
let skipping = '';
let skipError = '';
// What is unfolded, keyed by list; everything starts folded.
const unfolded = {};
// Share a skill, while it is open: { skills, pick, who, busy, error, done }.
let share = null;

// Hide chip / Show chip (#9825): one choice for every chat on this Mac, saved by the CLI; the chip redraws at once.
let chipChanged = () => {};
let chipSaving = false;
export function onChipChange(fn) {
  chipChanged = fn;
}

// show: true shows it, false hides it, undefined switches whatever is saved now.
export async function setChip($, show) {
  if (chipSaving) return undefined;
  let saved; // the saved choice: true hidden, false shown, undefined when it couldn't be saved
  chipSaving = true;
  $.ui.invalidate('ui.render');
  try {
    if (show === undefined) {
      const now = await $.process.run(['agentworks', 'plugin', 'chip'], { timeoutMs: 6000 });
      show = now.exitCode === 0 && !!JSON.parse(now.stdout.trim() || '{}').hidden;
    }
    const result = await $.process.run(['agentworks', 'plugin', 'chip', show ? 'on' : 'off'], { timeoutMs: 6000 });
    const out = result.exitCode === 0 ? JSON.parse(result.stdout.trim() || '{}') : null;
    if (out) {
      saved = !!out.hidden;
      if (data && !data.failed) data = { ...data, chip_hidden: saved };
    }
  } catch { /* unchanged; the button stays as it was */ }
  chipSaving = false;
  chipChanged();
  $.ui.invalidate('ui.render');
  return saved;
}

// Starts an app's sign-in: opens it in the default browser, or with copy puts the link on the clipboard so the person
// can paste it into another browser (owner, 22 Dec: the default one is often the wrong one).
export async function connectApp($, k, crewId, copy) {
  if (!k || connecting) return null;
  connecting = { title: k.title, copy: !!copy };
  waiting = null;
  connectNote = null;
  $.ui.invalidate('ui.render');
  const extra = ['--connect', k.title, ...(copy ? ['--copy'] : []), ...(crewId ? ['--crew-id', crewId] : [])];
  const r = (await readPane($, extra, 18000)) || {};
  connecting = null;
  const name = clean(k.title, 80);
  const note = (text, ok = true) => { connectNote = { title: k.title, text, ok }; };
  if (r.connected) {
    await refreshTeam($);
    connectNote = { title: k.title, text: clean(r.message, 220) || name + ' is connected.', ok: true, done: true };
  } else if (r.opened) note(clean(r.message, 220) || 'Opened ' + name + ' sign-in in your browser. Finish signing in there. This pane updates by itself.');
  else if (r.copied) note('Link copied. ' + PASTE_HINT);
  // No clipboard here (a remote machine, for example): show the link to copy by hand.
  else if (copy && r.auth_url) note('Copy this link. ' + PASTE_HINT + ' ' + String(r.auth_url));
  else note(clean(r.error || (copy ? 'Couldn’t copy the link. Run agentworks update in a terminal, then try again.' : 'Couldn’t open ' + name + ' sign-in.'), 220), false);
  if (connectNote.ok && !connectNote.done) waitForSignIn($, k.title);
  $.ui.invalidate('ui.render');
  return r;
}

async function skipSetup($, k) {
  if (skipping) return;
  skipping = k.id;
  skipError = '';
  $.ui.invalidate('ui.render');
  const r = await readPane($, ['--skip', k.id], 18000);
  skipping = '';
  if (r.skipped) await refreshTeam($);
  else skipError = clean(r.error || 'Couldn’t skip it. Run agentworks update in a terminal, then try again.', 160);
  $.ui.invalidate('ui.render');
}

async function openShare($, targets) {
  const mine = share = { skills: null, pick: '', who: targets[0].id, busy: false, error: '', done: null };
  $.ui.invalidate('ui.render');
  const r = await readPane($, ['--shareable'], 15000);
  if (share !== mine) return; // closed or opened again meanwhile
  share.skills = (r.skills || []).map(x => ({ name: clean(x.name, 80), about: clean(x.about, 160), status: clean(x.status, 16), by: clean(x.by, 40), stop: !!x.stop })).filter(x => x.name);
  if (!r.skills) share.error = clean(r.error || 'Couldn’t list your skills. Run agentworks update in a terminal, then try again.', 200);
  $.ui.invalidate('ui.render');
}

async function shareSkill($, targets) {
  const mine = share;
  if (!mine || mine.busy || !mine.pick) return;
  mine.busy = 'share';
  mine.error = '';
  $.ui.invalidate('ui.render');
  const r = await readPane($, ['--share', mine.pick, '--with', mine.who], 28000);
  mine.busy = false;
  if (r.shared) {
    mine.done = { name: clean(r.name, 80) || mine.pick, who: 'Everyone in ' + (mine.who === 'company' ? 'your organization' : (targets.find(t => t.id === mine.who) || {}).name || 'your Team').replace(' (this project)', ''), scripts: !!r.scripts };
    refreshTeam($); // the list behind this screen; the person doesn't wait for it
  } else mine.error = clean(r.error || 'Couldn’t share it. Try again.', 240);
  $.ui.invalidate('ui.render');
}

// Stops sharing the picked skill with everyone who has it; the person's own copy stays on this Mac.
async function unshareSkill($) {
  const mine = share;
  if (!mine || mine.busy || !mine.pick) return;
  mine.busy = 'stop';
  mine.error = '';
  $.ui.invalidate('ui.render');
  const r = await readPane($, ['--unshare', mine.pick], 28000);
  mine.busy = false;
  if (r.unshared) {
    mine.done = { name: clean(r.name, 80) || mine.pick, stopped: true };
    refreshTeam($);
  } else mine.error = clean(r.error || 'Couldn’t stop sharing it. Try again.', 240);
  $.ui.invalidate('ui.render');
}

// Called at session.start, never awaited there: when Recommended has an item this Mac has not seen on this server
// (tracked by the CLI in native-pane-seen.json), open the side pane once with what was just read.
export async function maybeAutoOpenOnNewOrg($) {
  if (open) return;
  const d = await readPane($, [], 6000);
  if (open || !d.attached || d.failed) return; // the person opened it meanwhile: that read decides
  data = d;
  readAt = Date.now();
  if (d.new_org_items && !d.chip_hidden) await showPane($); // a person who hid the chip asked for quiet
}

async function showPane($) {
  if (open) return true;
  try {
    const shown = await $.ui.open({ id: PANE, title: 'AgentWorks People', closeOnEscape: true });
    if (shown && shown.isPlaced === false && !shown.reason) return false;
  } catch { return false; }
  open = true;
  return true;
}

export async function openTeam($) {
  if (await showPane($)) await refreshTeam($);
}

function count(n, one, many) {
  return n === 1 ? '1 ' + one : (Number(n) || 0) + ' ' + many;
}

function ago(at) {
  const t = Date.parse(at || '');
  if (!t) return '';
  const m = Math.max(0, Math.round((Date.now() - t) / 60000));
  if (m < 1) return 'just now';
  if (m < 60) return m + ' min ago';
  const h = Math.round(m / 60);
  return h < 24 ? h + ' h ago' : Math.round(h / 24) + ' d ago';
}

const clean = (s, max = 200) => {
  const text = String(s || '').replace(/[\u0000-\u001f\u007f]+/g, ' ').trim();
  return text.length > max ? text.slice(0, max - 1) + '…' : text;
};

// A chat that was named from a pasted system block shows as plain "Chat", never the block's text.
function agentName(name) {
  const n = clean(name, 60);
  return !n || n.startsWith('[AGENTWORKS') ? 'Chat' : n;
}

const APP_KINDS = ['connect_app', 'app', 'vault_mcp'];
const SKILL_KINDS = ['skill', 'plugin', 'command'];
const APP_WHY = { slack: 'so a chat can watch a channel and wake on new posts', google: 'for Gmail, Drive and Calendar' };
// Set up once, in order: Slack, what the Team recommends, Google, other apps, then skills with scripts to review.
const todoRank = k => (k.kind !== 'connect_app' ? (SKILL_KINDS.includes(k.kind) ? 4 : 1) : /slack/i.test(k.title) ? 0 : /google/i.test(k.title) ? 2 : 3);

export function teamSections(d) {
  if (!d || d.failed) return { down: true, notice: ['Couldn’t reach the AgentWorks app.', 'Your chat keeps working. Open the AgentWorks app on this Mac, then try again.'] };
  if (!d.attached) return { notice: ['This chat isn’t connected to AgentWorks.', 'Ask your agent to connect this chat to AgentWorks. Then the people and agents in your project show here.'] };
  const aiTeammates = (d.ai_teammates || []).map(a => ({
    id: String(a.id || ''), mine: !!a.mine, name: clean(a.name, 60), person: clean(a.person, 40), online: a.online !== false,
    address: clean(a.address, 120), icon: clean(a.icon, 8), ai: true,
  }));
  const watchers = (d.watchers || []).map(w => ({ id: String(w.id || ''), name: clean(w.name, 80), where: clean(w.where, 80), project: clean(w.project, 60), on: !!w.on }))
    .filter(w => w.name);
  const kit = (d.kit || []).map(k => ({
    id: String(k.id || ''), kind: clean(k.kind, 32), title: clean(k.title, 160), purpose: clean(k.purpose, 200),
    account: clean(k.account, 80), provenance: clean(k.provenance, 24), state: clean(k.state, 16) || 'none', prompt: clean(k.prompt, 320),
    scripts: !!k.scripts, edited: !!k.edited, commands: (k.commands || []).map(x => clean(x, 80)).filter(Boolean),
    steps: (k.steps || []).length, done: Number(k.done) || 0, keys: (k.keys || []).slice(0, 12).map(x => clean(x, 80)),
  }));
  const ready = appReady;
  const base = {
    server: clean(d.server, 120), crewId: clean(d.crew_id, 120), aiTeammates, watchers,
    todo: kit.filter(k => !ready(k) && k.kind !== 'brain' && (!SKILL_KINDS.includes(k.kind) || k.scripts)).sort((x, y) => todoRank(x) - todoRank(y)),
    skills: kit.filter(k => SKILL_KINDS.includes(k.kind) && (ready(k) || !k.scripts)),
    apps: kit.filter(k => APP_KINDS.includes(k.kind) && ready(k)).sort((x, y) => todoRank(x) - todoRank(y)),
    keys: kit.filter(k => k.kind === 'secret'),
    shareWith: (d.share_targets || []).map(t => ({ id: String(t.id || ''), name: clean(t.name, 80) })).filter(t => t.id && t.name),
  };
  const projects = (d.projects || []).map(p => ({
    id: String(p.id || ''), name: clean(p.name, 80), team: clean(p.team, 60),
    thisFolder: !!p.this_folder, mine: !!p.mine, online: Number(p.online) || 0,
  })).filter(p => p.id || p.name);
  const crew = clean(d.crew_name, 80);
  if (!crew) return { ...base, orgView: true, projects };
  if (!d.team_on) return { ...base, crew, notice: [crew + ' isn’t shared.', 'The project’s owner shares it in AgentWorks.'] };
  if (!d.in_team) return { ...base, crew, notice: ['This agent isn’t shared with everyone in this project.', 'Ask your agent to share this chat with the team (or share it from the People page in AgentWorks) to see everyone here.'] };
  // Agents by the person whose they are, so a worker folds under its parent. Online first; chats still named
  // automatically (a trailing 8-character ID) last.
  const autoNamed = a => Number(/-[0-9a-f]{8}$/i.test(a.name));
  const agents = (d.agents || []).map(a => ({
    id: String(a.id || ''), name: agentName(a.name), mine: !!a.mine, person: a.mine ? '' : clean(a.person, 40) || 'Teammate',
    address: clean(a.address, 120), online: !!a.online, working: !!a.online && a.activity === 'running', cli: clean(a.cli, 40),
    icon: clean(a.icon, 8), ai: !!a.ai_teammate, parent: a.parent ? agentName(a.parent) : '', worker: !!a.worker,
  })).sort((x, y) => autoNamed(x) - autoNamed(y) || Number(y.online) - Number(x.online));
  // An AI Teammate is listed once, as an AI Teammate.
  const listed = new Set(aiTeammates.map(a => a.address).filter(Boolean));
  const teammates = agents.filter(a => !a.mine && !(a.ai && listed.has(a.address)));
  const people = [...new Set(teammates.map(a => a.person))];
  const shared = people.flatMap(p => agentTree(teammates.filter(a => a.person === p)))
    .sort((x, y) => autoNamed(x.agent) - autoNamed(y.agent) || Number(y.agent.online) - Number(x.agent.online));
  return { ...base, crew, agents, shared, mine: agentTree(agents.filter(a => a.mine)) };
}

// agentTree nests each agent under the agent it was forked from (the parent's name, within the same person), as the
// app's left menu does; an agent whose parent is not listed stays at the top level.
export function agentTree(agents) {
  const byName = new Map();
  for (const a of agents) if (a.name && !byName.has(a.name)) byName.set(a.name, a);
  const kids = new Map();
  const roots = [];
  for (const a of agents) {
    const parent = a.parent && byName.get(a.parent);
    if (parent && parent !== a) {
      if (!kids.has(parent)) kids.set(parent, []);
      kids.get(parent).push(a);
    } else roots.push(a);
  }
  const seen = new Set();
  const node = a => {
    if (seen.has(a)) return null; // a fork loop never draws twice
    seen.add(a);
    return { agent: a, children: (kids.get(a) || []).map(node).filter(Boolean) };
  };
  const tree = roots.map(node).filter(Boolean);
  // Anything only reachable through a loop still shows, at the top level.
  for (const a of agents) if (!seen.has(a)) tree.push(node(a));
  return tree;
}

// An AI teammate without its own emoji icon (or with a picture icon the pane can't draw).
const AI_ICON = '🤖';
const SHOWN = 5; // of one list; the rest fold into one line
const WATCH_PROMPT = 'With an AgentWorks Watcher, watch the Slack channel #';

// Puts a starting line in the message box for the person to finish; nothing is sent for them.
async function fillPrompt($, text) {
  try { await $.prompt.fill({ text, mode: 'append' }); } catch { /* the prompt box is not available here */ }
}

// A small mark per program, so a long list shows at a glance which agent runs on what.
// Names match whatever case the app sends ("claude" and "Claude Code" are both Claude).
const CLI_MARK = { claude: '✳', codex: '◎', cursor: '▲', muse: '◆', pi: 'π', antigravity: '✦' };
export const cliMark = cli => CLI_MARK[String(cli || '').trim().replace(/ code$/i, '').toLowerCase()] || '•';

// Pressing an agent or AI Teammate starts an ask in the prompt box; nothing is sent for the person. The line says
// whose agent it is, and carries its address when another listed agent has the same name, so the ask can't go to the
// wrong one.
export function askLine(a, listed) {
  const same = listed.some(b => b.name.toLowerCase() === a.name.toLowerCase() && b.address !== a.address && (a.mine || b.person === a.person));
  return 'Ask ' + (a.mine || !a.person ? '' : a.person + '’s ') + a.name + (same && a.address ? ' (' + a.address + ')' : '') + ': ';
}

const SHARED_BY = { team: 'Team', org_team: 'Team', org: 'Organization' };

// /agentworks is the one AgentWorks command (#9825, #9828), registered by this plugin: on its own (or /agentworks
// team) it opens the side pane, and /agentworks chip off|on hides or shows the chip above the chat box in every chat on
// this Mac (/agentworks chip alone switches it).
export async function registerAgentworksCommand($) {
  try {
    await $.command.register({ name: 'agentworks', description: 'Open the AgentWorks side pane: ask agents, use and share skills, apps and keys. /agentworks chip off|on hides or shows the AgentWorks chip.', argumentHint: '[chip off|on]' });
  } catch { /* a user skill named agentworks owns the name; the chip above the prompt still opens the pane */ }
}

// Every other /agentworks command (attach, share, auto…) only runs when the person typed it, through the AgentWorks
// hook: a plugin command can't hand a prompt on, so it goes into the chat box as the plugin skill's own name
// (/agentworks:connect …), which the hook accepts, and the person presses Enter.
async function onAgentworksCommand($, e) {
  const args = String((e && e.args) || '').trim();
  const words = args.toLowerCase().split(/\s+/).filter(Boolean);
  if (words[0] === 'chip') {
    const hidden = await setChip($, words[1] === 'on' ? true : words[1] === 'off' ? false : undefined);
    if (hidden === undefined) return { text: 'Couldn’t save that. Run agentworks update in a terminal, then try again.' };
    return { text: hidden ? 'The AgentWorks chip is hidden in every chat on this Mac. /agentworks chip on shows it again.' : 'The AgentWorks chip shows in every chat on this Mac.' };
  }
  if (!words.length || words[0] === 'team') {
    await openTeam($);
    return { text: 'Opened the AgentWorks side pane.' };
  }
  const line = '/agentworks:connect ' + args;
  try {
    const filled = await $.prompt.fill({ text: line, mode: 'replace' });
    if (!(filled && filled.isFilled === false)) return { text: 'Press Enter to run it.' };
  } catch { /* no prompt box here */ }
  return { text: 'Type ' + line + ' to run it.' };
}

async function onPaneClose($, e, next) {
  if (e.id === PANE) {
    open = false;
    share = null;
  }
  return next(e);
}

async function renderTeam($, e, next) {
  if (e.requestId !== PANE) return next(e);
  if (!data && !busy) {
    // Claude reloaded the plugin (an update) while the pane was open: read the list again instead of saying it can't.
    open = true;
    refreshTeam($);
  }
  const { Box, Text, Button } = $.ui.resolve(e);
  const s = teamSections(data);
  const rows = [];
  const redraw = () => $.ui.invalidate('ui.render');
  const line = (key, children) => rows.push(Box({ key, flexDirection: 'row', columnGap: 1, children }));
  const say = (key, text, props) => rows.push(Text({ key, dimColor: true, wrap: 'wrap', ...props, children: [text] }));
  const tag = text => (text ? [Text({ dimColor: true, wrap: 'truncate-end', children: [text] })] : []);
  const heading = (label, props) => Text({ key: 'h-' + label, weight: 'semibold', ...props, children: [label] });
  const gap = key => rows.push(Text({ key: 'sp-' + key, children: [' '] }));
  const fold = (key, label) => Button({ key, label: (unfolded[key] ? '▾ ' : '▸ ') + label, plain: true, onPress: () => { unfolded[key] = !unfolded[key]; redraw(); } });
  // The first few of a list, the rest behind one line.
  const list = (key, items, more, draw, shown = SHOWN) => {
    items.slice(0, shown).forEach(draw);
    const rest = items.slice(shown);
    if (rest.length) rows.push(fold(key, rest.length + ' ' + more));
    if (unfolded[key]) rest.forEach(draw);
  };
  // One name to press: a mark, the name, a short tag. Pressing it starts the message box.
  const name = (key, mark, label, small, text) => line('row-' + key, [
    ...(mark ? [Text({ children: [mark] })] : []),
    Button({ key, label: label + ' ›', plain: true, onPress: () => fillPrompt($, text) }),
    ...tag(small),
  ]);

  const sharing = share && (s.shareWith || []).length;
  const drawn = [sharing ? 'share' : '', s.orgView ? 'org' : 'team', unfolded.projects ? 'projects' : '', readAt].join('|');
  if (drawn !== screenKey) {
    screenKey = drawn;
    screenAt = Date.now();
  }

  // Set up once: things that go away when they are done.
  const setUpRows = () => {
    if (!s.todo || !s.todo.length) return;
    rows.push(heading('Set up once', { color: 'warning' }));
    list('todo-more', s.todo, 'more to set up', k => {
      const what = why => rows.push(Text({ key: 'todo-' + k.id, wrap: 'wrap', children: [Text({ weight: 'semibold', children: [k.title] }), why] }));
      if (k.kind === 'connect_app') {
        const app = /slack|google/i.exec(k.title);
        what(app ? ' ' + APP_WHY[app[0].toLowerCase()] : k.purpose ? ': ' + k.purpose : '');
        const busyHere = connecting && connecting.title === k.title ? connecting : null;
        line('do-' + k.id, [
          Button({ key: 'connect-' + k.id, label: busyHere && !busyHere.copy ? 'Opening…' : 'Connect', onPress: () => connectApp($, k, s.crewId) }),
          Button({ key: 'copy-' + k.id, label: busyHere && busyHere.copy ? 'Copying…' : 'Copy link', onPress: () => connectApp($, k, s.crewId, true) }),
        ]);
        if (connectNote && connectNote.title === k.title) say('note-' + k.id, connectNote.text, { dimColor: false, color: connectNote.ok ? 'success' : 'warning' });
        return;
      }
      const review = SKILL_KINDS.includes(k.kind);
      what(review ? ' has scripts, so look at it once before it is installed'
        : k.keys.length ? ' needs a key: ' + k.keys.join(', ') + '. Add it in AgentWorks › People › Recommended.'
          : k.done && k.steps ? ' (' + k.done + ' of ' + k.steps + ' steps done)' : ', recommended by your Team');
      line('do-' + k.id, [
        Button({ key: 'set-' + k.id, label: review ? 'Review' : k.done ? 'Continue' : 'Set up', onPress: () => fillPrompt($, k.prompt || 'Set up “' + k.title + '” from Recommended.') }),
        ...(k.kind === 'step' ? [Button({ key: 'skip-' + k.id, label: skipping === k.id ? 'Skipping…' : 'Skip', plain: true, onPress: () => skipSetup($, k) })] : []),
      ]);
    }, 3);
    if (skipError) say('skip-error', skipError, { dimColor: false, color: 'warning' });
    gap('todo');
  };

  // Ask: AI Teammates, then agents people shared, then your own folded into one line.
  const askRows = () => {
    const everyone = [...(s.aiTeammates || []), ...(s.agents || [])];
    if (!everyone.length && !s.crew) return;
    rows.push(heading('Ask'));
    if (!everyone.length) say('ask-none', 'No agents are shared here yet.');
    const agent = (node, depth, prefix) => {
      const a = node.agent;
      const key = prefix + (a.id || a.name);
      const kids = node.children;
      line('row-' + key, [
        ...(depth ? [Text({ dimColor: true, children: ['  '.repeat(depth) + '↳'] })] : []),
        Text({ children: [a.icon || (a.ai ? AI_ICON : cliMark(a.cli))] }),
        Button({ key, label: a.name + ' ›', plain: true, onPress: () => fillPrompt($, askLine(a, everyone)) }),
        ...tag([a.mine && !depth ? '' : a.person, a.working ? 'Working now' : a.online ? '' : 'Offline'].filter(Boolean).join(' · ')),
        ...(kids.length ? [fold('kids-' + key, String(kids.length) + ' under it')] : []),
      ]);
      if (unfolded['kids-' + key]) kids.forEach(k => agent(k, Math.min(depth + 1, 4), prefix));
    };
    list('ai-more', s.aiTeammates || [], 'more AI Teammates', (a, i) => name('ai-' + (a.id || i), a.icon || AI_ICON, a.name, ['AI Teammate', a.online ? '' : 'Offline'].filter(Boolean).join(' · '), askLine(a, everyone)));
    list('shared-more', s.shared || [], 'more shared agents', n => agent(n, 0, 'ask-'));
    if (s.mine && s.mine.length) {
      rows.push(fold('mine', 'Your agents (' + (s.agents || []).filter(a => a.mine).length + ')'));
      if (unfolded.mine) s.mine.forEach(n => agent(n, 0, 'own-'));
    }
    gap('ask');
  };

  // Skills: what the Team and Organization share arrives by itself; one row for each slash command.
  const skillRows = () => {
    const canShare = s.shareWith && s.shareWith.length;
    if (!s.skills || (!s.skills.length && !canShare)) return;
    line('h-skills', [heading('Skills'), ...(canShare ? [Button({ key: 'share', label: 'Share a skill', plain: true, onPress: () => openShare($, s.shareWith) })] : [])]);
    if (!s.skills.length) say('skills-none', 'Nothing is shared with you yet.');
    const items = s.skills.flatMap(k => (k.commands.length ? k.commands.map(c => ({ k, c })) : [{ k, c: '' }]));
    list('skills-more', items, 'more', ({ k, c }) => {
      const by = SHARED_BY[k.provenance] || '';
      if (c) name('skill-' + c, '/', c, [by, k.edited ? 'you edited it' : ''].filter(Boolean).join(' · '), '/' + c + ' ');
      else if (k.state === 'done') name('skill-' + k.id, '/', k.title, by, 'Use the ' + k.title + ' plugin to ');
      else name('skill-' + k.id, '○', k.title, [by, 'not on this Mac yet'].filter(Boolean).join(' · '), k.prompt || 'Install “' + k.title + '” from AgentWorks Recommended.');
    });
    gap('skills');
  };

  const appRows = () => {
    const apps = s.apps || [];
    const watchers = s.watchers || [];
    if (!apps.length && !(s.keys || []).length && !watchers.length) return;
    rows.push(heading('Apps and keys'));
    list('apps-more', apps, 'more apps', k => {
      if (/slack/i.test(k.title)) name('app-' + k.id, '●', k.title, ['Watch a channel', k.account].filter(Boolean).join(' · '), WATCH_PROMPT);
      else name('app-' + k.id, '●', k.title, k.account || SHARED_BY[k.provenance] || '', 'Use ' + k.title + ' through AgentWorks to ');
      if (connectNote && connectNote.done && connectNote.title === k.title) say('ready-' + k.id, connectNote.text, { dimColor: false, color: 'success' });
    });
    if (watchers.length) rows.push(fold('watchers', count(watchers.length, 'Slack Watcher', 'Slack Watchers')));
    if (unfolded.watchers) watchers.forEach(w => line('watch-' + w.id, [
      Text({ color: w.on ? 'success' : undefined, dimColor: !w.on, children: [w.on ? '  ●' : '  ○'] }),
      Text({ wrap: 'truncate-end', children: [w.name] }),
      ...tag([w.where !== w.name ? w.where : '', w.project, w.on ? '' : 'paused'].filter(Boolean).join(' · ')),
    ]));
    list('keys-more', s.keys || [], 'more keys', k => name('key-' + k.id, '🔑', k.title, SHARED_BY[k.provenance] || '', 'Use the AgentWorks key ' + k.title + ' to '));
    gap('apps');
  };

  // Projects this chat can join (owner, 22 Dec: twenty Join buttons filled the pane). The project this folder belongs
  // to shows with its Join button; the rest fold into one line, the person's own first, then those shared with them.
  const projectRows = () => {
    const projects = s.projects || [];
    rows.push(heading('Join a project'));
    if (joinError) say('join-err', joinError, { dimColor: false, color: 'warning' });
    if (!projects.length) {
      say('proj-0', 'Not in a shared project yet. Ask your agent to join a project when you’re ready.');
      return;
    }
    say('join-hint', 'Optional. Joining adds this chat to the project so its team can ask it.');
    // The name is plain text; only the separate Join button joins, so reading or scrolling the list never does.
    const row = p => {
      const id = p.id || p.name;
      line('proj-' + id, [
        Text({ wrap: 'truncate-end', children: [p.name] }),
        ...tag([p.thisFolder ? 'this folder' : '', p.team && p.team.toLowerCase() !== p.name.toLowerCase() ? p.team : '', p.online ? count(p.online, 'agent', 'agents') + ' online' : ''].filter(Boolean).join(' · ')),
        Button({ key: 'join-' + id, label: joiningId === id ? 'Joining…' : 'Join', onPress: () => joinProject($, p, drawn) }),
      ]);
    };
    projects.filter(p => p.thisFolder).forEach(row);
    const others = projects.filter(p => !p.thisFolder);
    if (!others.length) return;
    rows.push(fold('projects', others.length < projects.length ? count(others.length, 'more project', 'more projects') : count(others.length, 'project', 'projects')));
    if (!unfolded.projects) return;
    const mine = others.filter(p => p.mine);
    [['Your projects', mine], ['Shared with you', others.filter(p => !p.mine)]].forEach(([label, some]) => {
      if (!some.length) return;
      if (mine.length) say('proj-h-' + label, label);
      some.forEach(row);
    });
  };

  // Share a skill: pick one from this Mac, choose who gets it, Share.
  const shareRows = () => {
    const back = () => { share = null; redraw(); };
    rows.push(Button({ key: 'back', label: '‹ Back', plain: true, onPress: back }));
    if (share.done) {
      say('shared', (share.done.stopped ? 'Stopped sharing /' : 'Shared /') + share.done.name, { dimColor: false, color: 'success', weight: 'semibold' });
      say('shared-who', share.done.stopped ? 'It goes away for everyone in their next Claude chat, except copies they changed. Yours stays on this Mac.' : share.done.who + (share.done.scripts ? ' can review and install it from this pane, because it has scripts.' : ' gets it in the next Claude chat. Nobody installs anything.'));
      rows.push(Button({ key: 'done', label: 'Done', onPress: back }));
      return;
    }
    rows.push(heading('Share a skill'));
    if (!share.skills) say('share-loading', 'Looking at the skills on this Mac…');
    else if (!share.skills.length && !share.error) say('share-none', 'No skills on this Mac yet. Ask Claude to make one, then share it here.');
    const choice = (key, on, label, small, pick) => line('row-' + key, [
      Button({ key, label: (on ? '● ' : '○ ') + label, plain: true, onPress: () => { pick(); share.error = ''; redraw(); } }), ...tag(small),
    ]);
    const STATUS = { new: 'New', shared: 'Shared' };
    if (share.skills && share.skills.length) {
      list('share-more', share.skills, 'more', k => choice('pick-' + k.name, share.pick === k.name, k.name, STATUS[k.status] || 'Changed' + (k.by ? ' · shared by ' + k.by : ''), () => { share.pick = k.name; }), 8);
      gap('who');
      rows.push(heading('Who gets it'));
      s.shareWith.forEach(t => choice('who-' + t.id, share.who === t.id, t.name, '', () => { share.who = t.id; }));
      gap('go');
      if (share.pick) {
        line('do-share', [
          Button({ key: 'share-now', label: share.busy === 'share' ? 'Sharing…' : 'Share ' + share.pick, onPress: () => shareSkill($, s.shareWith) }),
          ...(share.skills.some(k => k.name === share.pick && k.stop) ? [Button({ key: 'unshare', label: share.busy === 'stop' ? 'Stopping…' : 'Stop sharing', plain: true, onPress: () => unshareSkill($) })] : []),
        ]);
      }
      else say('share-pick', 'Pick a skill first.');
      say('share-check', 'Its files are checked for keys and passwords first.');
    }
    if (share.error) say('share-error', share.error, { dimColor: false, color: 'warning' });
  };

  const refresh = label => Button({ key: 'refresh', label: busy ? 'Refreshing…' : label, plain: true, onPress: () => refreshTeam($) });
  if (busy && !data) say('loading', 'Loading your project…');
  else if (sharing) shareRows();
  else {
    const title = s.crew || (s.server ? 'Connected to ' + s.server : s.orgView ? 'Connected to AgentWorks' : '');
    line('top', [...(title ? [Text({ weight: 'semibold', wrap: 'truncate-end', children: [title] })] : []), refresh(s.down ? 'Try again' : 'Refresh')]);
    if (s.notice) {
      say('n1', s.notice[0], { dimColor: false });
      say('n2', s.notice[1]);
    }
    gap('top');
    setUpRows();
    askRows();
    skillRows();
    appRows();
    if (s.orgView) {
      projectRows();
      gap('projects');
    }
    line('foot', [
      ...(data && data.attached && !data.failed ? [Button({ key: 'chip', label: chipSaving ? 'Saving…' : data.chip_hidden ? 'Show chip above chat box' : 'Hide chip', plain: true, onPress: () => setChip($, !!data.chip_hidden) })] : []),
      ...tag([stale ? 'Couldn’t refresh' : '', readAt ? 'Updated ' + ago(new Date(readAt).toISOString()) : ''].filter(Boolean).join(' · ')),
    ]);
  }
  return Box({ flexDirection: 'column', paddingX: 1, children: rows });
}

export function registerTeam(on) {
  on('command.run', { command: 'agentworks' }, onAgentworksCommand);
  on('ui.close', onPaneClose);
  on('ui.render', { component: 'Pane' }, renderTeam);
}
