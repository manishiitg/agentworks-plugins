// #3357 Team pane: what is waiting for this chat and who is around in its Team.
// It only shows what the AgentWorks app returns for this exact attached session
// (agentworks plugin team-pane); it never answers or sends anything. An agent opens
// to its last messages when the server allows it; "Use in this chat" only fills the
// prompt box, the person presses Enter.
// #3393 Team kit: the person's Team setups (state from the app); "Set this up" only fills the
// prompt box, the agent does the setup with the Team setup tools after the person presses Enter.
// Refreshes at session start, turn end and on Refresh, never on a timer.
const PANE = 'agentworks-team';
let open = false;
let busy = false;
let data = null; // the last JSON line, or { failed: true }
let readAt = 0;
let revision = 0;
// One agent opened in the pane (its row, last messages when shared Live), or null for the list.
let view = null; // { id, name, busy, data, used }
let joiningId = '';
// Joining a project is the pane's one action that changes sharing, so a press only counts on the screen it was drawn
// for, and only once that screen has been still for a moment: a click that lands while the pane is switching views
// (Back, Refresh, a new read) must not join whichever project row moved under the pointer (owner, 21 Dec).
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

export async function refreshTeam($) {
  if (!open) return;
  const request = ++revision;
  busy = true;
  $.ui.invalidate('ui.render');
  const next = await readPane($, []);
  if (request !== revision) return;
  data = next;
  readAt = Date.now();
  busy = false;
  $.ui.invalidate('ui.render');
}

async function readPane($, extra, timeoutMs) {
  try {
    const result = await $.process.run(['agentworks', 'plugin', 'team-pane', 'claude', ...extra], { timeoutMs: timeoutMs || (extra.length ? 20000 : 6000) });
    const line = result.exitCode === 0 ? result.stdout.trim() : '';
    if (line.startsWith('{') && line.length < 512 * 1024) return JSON.parse(line);
  } catch { /* shown as "couldn't reach the app" */ }
  return { failed: true };
}

async function openAgent($, a) {
  const request = ++revision;
  view = { id: a.id, name: a.name, row: a, busy: true, data: null, used: false };
  $.ui.invalidate('ui.render');
  const d = await readPane($, ['--agent', a.id]);
  if (request !== revision || !view || view.id !== a.id) return;
  view = { ...view, busy: false, data: d };
  $.ui.invalidate('ui.render');
}

// Fork to my Mac: AgentWorks copies a teammate's agent to this person's own Mac (the server decides if it may).
async function forkToMac($, d) {
  if (!view || view.fork === 'working' || view.fork === 'done') return;
  view = { ...view, fork: 'working', forkError: '' };
  $.ui.invalidate('ui.render');
  const r = await readPane($, ['--fork', d.agent.id], 50000);
  if (!view) return;
  view = { ...view, fork: r.forked ? 'done' : '', forkError: r.forked ? '' : clean(r.error, 240) || 'Couldn’t copy this agent.' };
  $.ui.invalidate('ui.render');
}

// One Recommended item opened in the pane, or null.
let kitId = null;
let kitFilled = false;
let kitSubmitted = false;
let kitConnecting = false;
let kitConnectNotice = '';
let kitConnectError = '';
let kitFolds = { ready: false, steps: false, done: false, mine: false }; // Recommended and People folds, closed by default

function resetKitActionState() {
  kitFilled = false;
  kitSubmitted = false;
  kitConnecting = false;
  kitConnectNotice = '';
  kitConnectError = '';
}

export async function connectApp($, k, crewId) {
  if (!k || kitConnecting) return null;
  kitConnecting = true;
  kitConnectNotice = '';
  kitConnectError = '';
  $.ui.invalidate('ui.render');
  const extra = crewId ? ['--connect', k.title, '--crew-id', crewId] : ['--connect', k.title];
  const r = await readPane($, extra, 18000);
  kitConnecting = false;
  if (r && r.connected) {
    kitConnectNotice = clean(r.message, 220) || (clean(k.title, 80) + ' is connected and ready.');
    await refreshTeam($);
    return r;
  }
  if (r && r.opened) {
    kitConnectNotice = clean(r.message, 220) || ('Opened ' + clean(k.title, 80) + ' sign-in in your browser. Finish signing in, then press Refresh.');
    $.ui.invalidate('ui.render');
    return r;
  }
  kitConnectError = clean((r && r.error) || ('Couldn’t open ' + clean(k.title, 80) + ' sign-in directly.'), 220);
  $.ui.invalidate('ui.render');
  return r;
}

export async function fillKit($, k) {
  const text = clean(k.prompt, 320) || ('Set up ' + clean(k.title, 160) + ' from Recommended');
  kitSubmitted = false;
  kitFilled = false;
  // Submit directly via $.prompt.submit({ text }); fall back to $.prompt.fill if submit throws or drops.
  // Never read $.prompt as a value (e.g. `if ($.prompt)`): Claude Code then refuses to load the whole module.
  try {
    const result = await $.prompt.submit({ text });
    const drop = result && typeof result.drop === 'string' ? result.drop : '';
    if (!drop) {
      kitSubmitted = true;
      $.ui.invalidate('ui.render');
      return;
    }
  } catch { /* fall back to filling the prompt box */ }
  try {
    const filled = await $.prompt.fill({ text, mode: 'append' });
    kitFilled = !(filled && filled.isFilled === false);
  } catch { /* the prompt box is not available here */ }
  $.ui.invalidate('ui.render');
}

// Called once at session.start: if new Org/Recommended items appeared since last seen
// (tracked by the CLI in native-pane-seen.json), open the side pane automatically once.
export async function maybeAutoOpenOnNewOrg($) {
  if (open) return;
  try {
    const d = await readPane($, [], 3000);
    if (d && d.attached) {
      data = d;
      readAt = Date.now();
      if (d.new_org_items) {
        await openTeam($);
      }
    }
  } catch { /* quiet fallback */ }
}

function backToTeam($) {
  view = null;
  ++revision;
  void refreshTeam($);
}

// Puts a short note or question about the opened agent in the prompt box; nothing is sent for the person.
async function useInChat($, d, question) {
  const a = d.agent;
  let text = '';
  if (a.kind === 'ai_teammate') {
    const addr = a.address ? ' (' + clean(a.address, 120) + ')' : '';
    text = 'Ask “' + clean(a.name, 60) + '”' + addr + (question ? ': ' + clean(question, 240) : ': ');
  } else {
    const who = a.mine ? 'my agent' : (a.person ? clean(a.person, 40) + '’s agent' : 'a teammate’s agent');
    const said = (a.messages || []).slice(-3).map(m => (m.role === 'user' ? 'Asked: ' : 'Said: ') + clean(m.text, 240));
    if (!said.length && a.doing) said.push('Working on: ' + clean(a.doing, 160));
    if (!said.length && a.last) said.push('Last message: ' + clean(a.last, 240));
    const last = said.join(' / ');
    text = 'About “' + clean(a.name, 60) + '” (' + who + ', ' + statusLine(a) + ')' + (last ? ': ' + last : '') + ' ';
  }
  try {
    const filled = await $.prompt.fill({ text, mode: 'append' });
    if (view && filled && filled.isFilled !== false) view = { ...view, used: true };
  } catch { /* the prompt box is not available here */ }
  $.ui.invalidate('ui.render');
}

export async function openTeam($) {
  if (!open) {
    const shown = await $.ui.open({ id: PANE, title: 'AgentWorks People', closeOnEscape: true });
    if (shown && shown.isPlaced === false && !shown.reason) return;
    open = true;
  }
  await refreshTeam($);
}

export async function registerTeamCommand($) {
  try {
    await $.command.register({ name: 'team', description: 'Show what is waiting for you, Recommended setups, and people in this project' });
  } catch { /* another plugin owns /team; the chip above the prompt still opens the pane */ }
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

const ASK_STATE = { open: 'New', in_progress: 'In progress', blocked: 'Blocked', needs_you: 'Waiting on you', stalled: 'No reply yet' };
const clean = (s, max = 200) => {
  const text = String(s || '').replace(/[\u0000-\u001f\u007f]+/g, ' ').trim();
  return text.length > max ? text.slice(0, max - 1) + '…' : text;
};
const titled = (ref, title) => (/^#\d+$/.test(ref || '') ? ref + ' ' : '') + clean(title);

const ACCESS_LABEL = { collaborate: 'Collaborate', view: 'View', ask: 'Ask' };

// A chat that was named from a pasted system block shows as plain "Chat", never the block's text.
function agentName(name) {
  const n = clean(name, 60);
  return !n || n.startsWith('[AGENTWORKS') ? 'Chat' : n;
}

// Recommended in every pane view (owner, 21 Dec): only what is still to do is listed; ready-to-use items (keys,
// Brain, connected apps), the project's Team setup steps and done items each fold into one line you can open.
function kitRows($, rows, kit, Box, Text, Button, heading) {
  const todo = kit.filter(k => k.kind !== 'step' && k.state !== 'done' && k.state !== 'available');
  const ready = kit.filter(k => k.kind !== 'step' && k.state === 'available');
  const steps = kit.filter(k => k.kind === 'step' && k.state !== 'done');
  const done = kit.filter(k => k.state === 'done');
  rows.push(heading('Recommended', todo.length ? todo.length + ' to do' : undefined));
  const row = k => Box({ key: 'kit-' + k.id, flexDirection: 'row', columnGap: 1, children: [
    Text({ color: (k.state === 'done' || k.state === 'available') ? 'success' : (k.state === 'key' || k.state === 'update') ? 'warning' : undefined, dimColor: k.state === 'none', children: [KIT_MARK[k.state] || '○'] }),
    Button({ key: 'kit-open-' + k.id, label: k.title + ' ›', plain: true, onPress: () => { kitId = k.id; resetKitActionState(); $.ui.invalidate('ui.render'); } }),
    ...(k.state !== 'done' && kitRowTag(k) ? [Text({ dimColor: true, wrap: 'truncate-end', children: [kitRowTag(k)] })] : []),
  ] });
  todo.forEach(k => rows.push(row(k)));
  if (!todo.length) rows.push(Text({ key: 'kit-none', dimColor: true, children: ['Nothing to set up.'] }));
  const fold = (name, items, label) => {
    if (!items.length) return;
    rows.push(Button({ key: 'kit-fold-' + name, label: (kitFolds[name] ? '▾ ' : '▸ ') + label, plain: true, onPress: () => { kitFolds[name] = !kitFolds[name]; $.ui.invalidate('ui.render'); } }));
    if (kitFolds[name]) items.forEach(k => rows.push(row(k)));
  };
  fold('ready', ready, ready.length + ' ready to use');
  fold('steps', steps, count(steps.length, 'Team setup step', 'Team setup steps'));
  fold('done', done, done.length + ' done');
}

export function teamSections(d) {
  if (!d || d.failed) return { notice: ['Couldn’t reach the AgentWorks app.', 'Open the AgentWorks app on this Mac, then press Refresh. Your chat keeps working meanwhile.'], aiTeammates: [] };
  if (!d.attached) return { notice: ['This chat isn’t connected to AgentWorks.', 'Ask your agent to connect this chat to AgentWorks. Then the people and agents in your project show here.'], aiTeammates: [] };
  const aiTeammates = (d.ai_teammates || []).map(a => ({
    id: String(a.id || ''), mine: !!a.mine, name: clean(a.name, 60), person: clean(a.person, 40), project: clean(a.project, 60),
    access: ACCESS_LABEL[a.access] || 'Ask', online: a.online !== false, purpose: clean(a.purpose, 300),
    address: clean(a.address, 120), examples: (a.examples || []).slice(0, 5).map(x => clean(x, 160)).filter(Boolean),
  }));
  const needs = (d.needs || []).map(n => ({
    title: titled(n.ref, n.line),
    meta: 'From ' + (n.mine ? 'your ' : n.person ? clean(n.person, 40) + '’s ' : '') + clean(n.agent, 60) + ' · ' + ago(n.at) + ' · answer in AgentWorks',
  }));
  const kit = (d.kit || []).map(k => ({
    id: String(k.id || ''), kind: clean(k.kind, 32), keyMode: clean(k.key_mode, 16),
    title: clean(k.title, 160), purpose: clean(k.purpose, 200),
    provenance: clean(k.provenance, 24), state: KIT_STATE[k.state] ? k.state : 'none',
    action: clean(k.action, 24), prompt: clean(k.prompt, 320),
    localCopy: !!k.local_copy, localPath: clean(k.local_path, 240),
    steps: (k.steps || []).slice(0, 12).map(x => clean(x, 200)), done: Number(k.done) || 0, keys: (k.keys || []).slice(0, 12).map(x => clean(x, 80)),
  })).sort((x, y) => Number(x.state === 'done') - Number(y.state === 'done'));
  const server = clean(d.server, 120);
  const crewId = clean(d.crew_id, 120);
  const orgTeams = (d.org_teams || []).map(t => clean(t, 60)).filter(Boolean);
  const projects = (d.projects || []).map(p => ({
    id: String(p.id || ''), name: clean(p.name, 80), team: clean(p.team, 60),
    thisFolder: !!p.this_folder, needs: Number(p.needs) || 0, online: Number(p.online) || 0,
  })).filter(p => p.id || p.name);
  if (!d.crew_name) return { orgView: true, server, crewId, orgTeams, projects, needs, aiTeammates, kit };
  if (!d.team_on) return { server, crewId, notice: [clean(d.crew_name, 80) + ' isn’t shared.', 'The project’s owner shares it in AgentWorks.'], aiTeammates, kit };
  if (!d.in_team) return { server, crewId, notice: ['This agent isn’t shared with everyone in this project.', 'Ask your agent to share this chat with the team (or share it from the People page in AgentWorks) to see everyone here.'], aiTeammates, kit };
  const asks = (d.asks || []).map(a => ({
    title: titled(a.ref, a.title),
    state: ASK_STATE[a.state] || 'Open',
    meta: (a.asked_by ? 'Asked by ' + clean(a.asked_by, 60) + ' · ' : '') + ago(a.at),
    last: a.last ? clean(a.last, 160) : '',
  }));
  // Grouped by Team member like the Team panel: you first, then teammates in order.
  const groups = [];
  const group = key => {
    let g = groups.find(x => x.key === key);
    if (!g) groups.push(g = { key, who: key === 'mine' ? 'You' : key.slice(2), agents: [] });
    return g;
  };
  for (const a of d.agents || []) {
    const g = group(a.mine ? 'mine' : 'p:' + (clean(a.person, 40) || 'Teammate'));
    g.agents.push({ id: String(a.id || ''), name: agentName(a.name), online: !!a.online, busy: !!a.online && a.activity === 'running', line: statusLine(a),
      cli: clean(a.cli, 40), model: clean(a.model, 60), purpose: clean(a.purpose, 300) });
  }
  // Each teammate's own dot: active now or not, the Team tab's people dot (you are not listed). A teammate with no
  // shared agent still shows as a person, so "2 people online" never sits next to "only your agents" (owner, 21 Dec).
  for (const p of d.people || []) {
    if (!clean(p.name, 40)) continue;
    Object.assign(group('p:' + clean(p.name, 40)), { personOnline: !!p.online, personLine: clean(p.line, 80) });
  }
  const peopleOnline = (d.people || []).filter(p => p.online).length;
  // Teammates first (active ones on top); your own agents last, folded into one line.
  const rank = g => (g.key === 'mine' ? 2 : g.personOnline ? 0 : 1);
  groups.sort((x, y) => rank(x) - rank(y));
  for (const g of groups) g.agents.sort((x, y) => Number(y.online) - Number(x.online));
  // Working now across every Team member first; the groups below list the rest.
  const working = groups.flatMap(g => g.agents.filter(a => a.busy).map(a => ({ ...a, who: g.who })));
  return { crew: clean(d.crew_name, 80), crewId, server, needs, asks, groups, peopleOnline, kit, working, aiTeammates };
}

// A small mark per program, so a long list shows at a glance which agent runs on what.
const CLI_MARK = { 'Claude Code': '✳', Codex: '◎', Cursor: '▲', Muse: '◆', Pi: 'π', Antigravity: '✦' };
export function cliTag(cli) {
  return cli ? (CLI_MARK[cli] || '•') + ' ' + cli.replace(/ Code$/, '') : '';
}

function statusLine(a) {
  return a.online ? (a.activity === 'running' ? 'Working now' : 'Idle') : clean(a.offline_line, 80) || 'Offline';
}

const KIT_MARK = { available: '●', none: '○', progress: '◐', update: '↻', done: '✓', key: '!' };
const KIT_SHORT = { available: 'Ready', none: 'Not started', progress: 'In progress', update: 'Update', done: 'Installed', key: 'Needs a key' };
const KIT_STATE = { available: 'Ready to use here', none: 'Not started', progress: 'In progress', update: 'Update available', done: 'Done', key: 'Needs a key you add in AgentWorks' };

function kitRowTag(k) {
  if (k.kind === 'secret') return k.keyMode === 'masked' ? 'masked' : 'open';
  if (k.kind === 'brain') return k.localCopy ? 'Local copy' : 'Brain tool';
  if (k.kind === 'connect_app') return k.state === 'available' ? 'Ready' : 'Connect';
  if (k.kind === 'vault_mcp' || k.kind === 'app') return 'Ready';
  if (k.kind === 'skill' || k.kind === 'plugin') {
    if (k.state === 'done') return 'Installed';
    if (k.state === 'update') return 'Update';
    return 'Install';
  }
  return KIT_SHORT[k.state] || '';
}

function kitActionLabel(k) {
  if (k.kind === 'connect_app' && k.state !== 'available') return 'Connect';
  if (k.kind === 'skill' || k.kind === 'plugin') {
    if (k.state === 'done') return 'Re-check';
    if (k.state === 'update') return 'Update';
    return 'Install';
  }
  if (k.action === 'use_here') return 'Use here';
  return k.state === 'done' ? 'Check it again' : 'Set up';
}

// One Text per line: the desktop pane runs a block's newlines together. Markdown is read as
// plain lines (table rows as "a · b", no separator rows or heading marks); an attachment path
// shows as a short note.
export function chatLines(text) {
  const out = [];
  for (let raw of String(text || '').split('\n')) {
    let line = raw.trim();
    if (!line || /^\|?\s*:?-{3,}:?\s*(\|\s*:?-{3,}:?\s*)*\|?$/.test(line)) continue;
    if (/^📁 Files in context:/.test(line)) { out.push({ text: '📎 Attached a file', dim: true }); continue; }
    if (line.startsWith('|') && line.endsWith('|')) line = line.slice(1, -1).split('|').map(c => c.trim()).filter(Boolean).join(' · ');
    line = line.replace(/^#{1,6}\s+/, '').replace(/\*\*(.+?)\*\*/g, '$1').replace(/`([^`]+)`/g, '$1');
    if (out.length < 40) out.push({ text: clean(line, 400) });
  }
  return out.length ? out : [{ text: '…' }];
}

const NOTE = {
  not_live: 'This chat isn’t shared with everyone in this project, so only its status shows here. Its owner can share it from the People page in AgentWorks.',
  open_in_app: 'No chat to show: it isn’t shared with you, it’s empty, or its Mac is off. Open it in AgentWorks, or ask it from your chat.',
  ai_teammate: 'Online AI Teammate. Ask it from your chat here, or open it in AgentWorks.',
  unavailable: 'Couldn’t read this chat right now. Its Mac may be off; try again later.',
};

async function onTeamCommand($) {
  await openTeam($);
  return {};
}

async function onPaneClose($, e, next) {
  if (e.id === PANE) {
    open = false;
    view = null;
    kitId = null;
  }
  return next(e);
}

async function renderTeam($, e, next) {
  if (e.requestId !== PANE) return next(e);
  const { Box, Text, Button } = $.ui.resolve(e);
  const s = teamSections(data);
  const rows = [];
  const heading = (label, count, color) => Text({ key: 'h-' + label, weight: 'semibold', color, children: [label + (count === undefined ? '' : ' (' + count + ')')] });
  const kitOpen = kitId && s.kit ? s.kit.find(k => k.id === kitId) : null;
  const drawn = [view ? 'agent:' + view.id : '', kitOpen ? 'kit:' + kitOpen.id : '', s.orgView ? 'org' : 'team', readAt].join('|');
  if (drawn !== screenKey) {
    screenKey = drawn;
    screenAt = Date.now();
  }
  if (kitOpen) return Box({ flexDirection: 'column', paddingX: 1, children: renderKit($, e, kitOpen, s.crewId) });
  if (view) return Box({ flexDirection: 'column', paddingX: 1, children: renderAgent($, e, view) });
  if (busy && !data) rows.push(Text({ key: 'loading', dimColor: true, children: ['Loading your project…'] }));
  else {
    // AI Teammates first (#9576, #9755): they belong to the person's org/Teams, so they show even before joining a project.
    if (s.orgView) {
      rows.push(Text({ key: 'org-h', weight: 'semibold', wrap: 'wrap', children: [s.server ? 'Connected to ' + s.server : 'Connected to AgentWorks'] }));
      if (s.orgTeams && s.orgTeams.length) {
        rows.push(Text({ key: 'org-teams', dimColor: true, wrap: 'wrap', children: ['Teams: ' + s.orgTeams.join(', ')] }));
      }
      rows.push(Text({ key: 'sp-org', children: [' '] }));
    }
    if (s.aiTeammates && s.aiTeammates.length) {
      rows.push(heading('AI Teammates', s.aiTeammates.length));
      s.aiTeammates.forEach((a, i) => rows.push(Box({ key: 'ai-' + i, flexDirection: 'row', columnGap: 1, children: [
        Text({ color: a.online ? 'success' : undefined, dimColor: !a.online, children: [a.online ? '●' : '○'] }),
        a.id ? Button({ key: 'aiopen-' + a.id, label: a.name + ' ›', plain: true, onPress: () => openAgent($, a) }) : Text({ children: [a.name] }),
        Text({ dimColor: true, wrap: 'truncate-end', children: [[a.mine ? 'Yours' : a.person, a.access].filter(Boolean).join(' · ')] }),
      ] })));
      rows.push(Text({ key: 'sp-ai', children: [' '] }));
    }
    if (s.orgView) {
      if (s.needs && s.needs.length) {
        rows.push(heading('Needs you', s.needs.length, 'warning'));
        s.needs.forEach((n, i) => rows.push(Box({ key: 'oneed' + i, flexDirection: 'column', children: [
          Text({ wrap: 'truncate-end', children: [n.title] }),
          Text({ dimColor: true, wrap: 'truncate-end', children: [n.meta] }),
        ] })));
        rows.push(Text({ key: 'sp-oneeds', children: [' '] }));
      }
      if (s.kit && s.kit.length) {
        kitRows($, rows, s.kit, Box, Text, Button, heading);
        rows.push(Text({ key: 'sp-okit', children: [' '] }));
      }
      rows.push(heading('Join a project', s.projects && s.projects.length ? s.projects.length : undefined));
      if (joinError) rows.push(Text({ key: 'join-err', color: 'warning', wrap: 'wrap', children: [joinError] }));
      if (s.projects && s.projects.length) {
        rows.push(Text({ key: 'join-hint', dimColor: true, wrap: 'wrap', children: ['Optional. Joining adds this chat to the project so its team can ask it.'] }));
        s.projects.forEach((p, i) => {
          const id = p.id || p.name;
          const meta = [
            p.thisFolder ? 'this folder' : '',
            p.team && p.team.toLowerCase() !== p.name.toLowerCase() ? p.team : '',
            p.needs ? count(p.needs, 'need', 'needs') : '',
            p.online ? count(p.online, 'agent', 'agents') + ' online' : '',
          ].filter(Boolean).join(' · ');
          // The name is plain text; only the separate Join button joins, so reading or scrolling the list never does.
          rows.push(Box({ key: 'proj-' + i, flexDirection: 'row', columnGap: 1, children: [
            Text({ wrap: 'truncate-end', children: [p.name] }),
            ...(meta ? [Text({ dimColor: true, wrap: 'truncate-end', children: [meta] })] : []),
            Button({ key: 'join-' + id, label: joiningId === id ? 'Joining…' : 'Join', onPress: () => joinProject($, p, drawn) }),
          ] }));
        });
      } else {
        rows.push(Text({ key: 'proj-0', dimColor: true, wrap: 'wrap', children: ['Not in a shared project yet. Ask your agent to join a project when you’re ready.'] }));
      }
    } else if (s.notice) {
      rows.push(Text({ key: 'n1', weight: 'semibold', wrap: 'wrap', children: [s.notice[0]] }));
      rows.push(Text({ key: 'n2', dimColor: true, wrap: 'wrap', children: [s.notice[1]] }));
      if (s.kit && s.kit.length) {
        rows.push(Text({ key: 'sp-nkit', children: [' '] }));
        kitRows($, rows, s.kit, Box, Text, Button, heading);
      }
    } else {
    rows.push(heading('Needs you', s.needs.length, s.needs.length ? 'warning' : undefined));
    if (!s.needs.length) rows.push(Text({ key: 'n0', dimColor: true, children: ['Nothing needs you.'] }));
    s.needs.forEach((n, i) => rows.push(Box({ key: 'need' + i, flexDirection: 'column', children: [
      Text({ wrap: 'truncate-end', children: [n.title] }),
      Text({ dimColor: true, wrap: 'truncate-end', children: [n.meta] }),
    ] })));
    rows.push(Text({ key: 'sp1', children: [' '] }));
    if (!s.kit.length) {
      rows.push(heading('Recommended'));
      rows.push(Text({ key: 'k0', dimColor: true, wrap: 'wrap', children: ['Nothing is recommended in this project yet. Its owner adds setups in AgentWorks › People › Recommended.'] }));
    } else kitRows($, rows, s.kit, Box, Text, Button, heading);
    rows.push(Text({ key: 'spk', children: [' '] }));
    rows.push(heading('Asks for this agent', s.asks.length));
    if (!s.asks.length) rows.push(Text({ key: 'a0', dimColor: true, children: ['No agent has asked this one for anything.'] }));
    s.asks.forEach((a, i) => rows.push(Box({ key: 'ask' + i, flexDirection: 'column', children: [
      Text({ wrap: 'truncate-end', children: [a.title + '  · ' + a.state] }),
      Text({ dimColor: true, wrap: 'truncate-end', children: [a.meta] }),
      ...(a.last ? [Text({ dimColor: true, italic: true, wrap: 'truncate-end', children: ['Last: ' + a.last] })] : []),
    ] })));
    rows.push(Text({ key: 'sp2', children: [' '] }));
    rows.push(heading('Working now', s.working.length, s.working.length ? 'success' : undefined));
    if (!s.working.length) rows.push(Text({ key: 'w0', dimColor: true, children: ['No agent is working right now.'] }));
    s.working.forEach((a, i) => rows.push(Box({ key: 'work-' + i, flexDirection: 'row', columnGap: 1, children: [
      Text({ color: 'success', children: ['●'] }),
      a.id ? Button({ key: 'wopen-' + a.id, label: a.name + ' ›', plain: true, onPress: () => openAgent($, a) }) : Text({ children: [a.name] }),
      Text({ dimColor: true, wrap: 'truncate-end', children: [[cliTag(a.cli), a.who === 'You' ? 'yours' : a.who].filter(Boolean).join(' · ')] }),
    ] })));
    rows.push(Text({ key: 'spw', children: [' '] }));
    rows.push(Text({ key: 'h-Team', weight: 'semibold', children: ['People'] }));
    const teammates = s.groups.filter(g => g.key !== 'mine');
    rows.push(Text({ key: 'h-Team-on', dimColor: true, children: [teammates.length ? count(s.peopleOnline, 'teammate', 'teammates') + ' online' : 'You’re the only person in this project so far.'] }));
    const agentRow = (g, a, i) => Box({ key: 'agent-' + g.key + i, flexDirection: 'row', columnGap: 1, children: [
      Text({ color: a.online ? 'success' : undefined, dimColor: !a.online, children: [a.online ? '●' : '○'] }),
      a.id ? Button({ key: 'open-' + a.id, label: a.name + ' ›', plain: true, onPress: () => openAgent($, a) }) : Text({ children: [a.name] }),
      // One line per agent: a status only when it says more than Idle. Two-line rows read as the status belonging to the next name.
      ...([cliTag(a.cli), a.line && a.line !== 'Idle' ? a.line.replace(/ · Idle$/, '') : ''].some(Boolean) ? [Text({ dimColor: true, wrap: 'truncate-end', children: [[cliTag(a.cli), a.line && a.line !== 'Idle' ? a.line.replace(/ · Idle$/, '') : ''].filter(Boolean).join(' · ')] })] : []),
    ] });
    s.groups.forEach(g => {
      const on = g.agents.filter(a => a.online).length;
      const rest = g.agents.filter(a => !a.busy);
      if (g.key === 'mine') {
        // Your own agents are one line you can open: they are already in your own sidebar.
        rows.push(Button({ key: 'who-mine', label: (kitFolds.mine ? '▾ ' : '▸ ') + 'Your agents · ' + on + ' of ' + g.agents.length + ' online', plain: true, onPress: () => { kitFolds.mine = !kitFolds.mine; $.ui.invalidate('ui.render'); } }));
        if (kitFolds.mine) rest.forEach((a, i) => rows.push(agentRow(g, a, i)));
        return;
      }
      rows.push(Box({ key: 'who-' + g.key, flexDirection: 'row', columnGap: 1, children: [
        // A person's dot is the person (active now), separate from their agents' dots below.
        Text({ color: g.personOnline ? 'success' : undefined, dimColor: !g.personOnline, children: [g.personOnline ? '◉' : '◌'] }),
        Text({ weight: 'semibold', children: [g.who] }),
        Text({ dimColor: true, wrap: 'truncate-end', children: [[g.personLine || (g.personOnline ? 'Active now' : 'Away'), g.agents.length ? on + ' of ' + count(g.agents.length, 'agent', 'agents') + ' online' : 'no shared agents'].join(' · ')] }),
      ] }));
      rest.forEach((a, i) => rows.push(agentRow(g, a, i)));
    });
    }
  }
  rows.push(Text({ key: 'sp3', children: [' '] }));
  rows.push(Box({ key: 'foot', flexDirection: 'row', columnGap: 2, children: [
    Button({ key: 'refresh', label: busy ? 'Refreshing…' : 'Refresh', plain: true, onPress: () => refreshTeam($) }),
    Text({ dimColor: true, wrap: 'truncate-end', children: [[readAt ? 'Updated ' + ago(new Date(readAt).toISOString()) : '', !s.orgView && s.server ? s.server : ''].filter(Boolean).join(' · ')] }),
  ] }));
  return Box({ flexDirection: 'column', paddingX: 1, children: rows });
}

function renderKit($, e, k, crewId) {
  const { Box, Text, Button } = $.ui.resolve(e);
  const rows = [Button({ key: 'back', label: '‹ Recommended', plain: true, onPress: () => { kitId = null; resetKitActionState(); $.ui.invalidate('ui.render'); } })];
  rows.push(Text({ key: 'name', weight: 'semibold', wrap: 'wrap', children: [k.title] }));
  if (k.purpose) rows.push(Text({ key: 'purpose', dimColor: true, wrap: 'wrap', children: [k.purpose] }));
  rows.push(Text({ key: 'state', color: k.state === 'done' || k.state === 'available' ? 'success' : k.state === 'key' ? 'warning' : undefined, children: [KIT_STATE[k.state]] }));
  if (k.steps.length) {
    rows.push(Text({ key: 'sp', children: [' '] }));
    rows.push(Text({ key: 'steps', weight: 'semibold', children: ['Steps (' + Math.min(k.done, k.steps.length) + ' of ' + k.steps.length + ' checked)'] }));
    k.steps.forEach((x, i) => rows.push(Text({ key: 'step' + i, wrap: 'wrap', children: [(k.state === 'done' ? '✓ ' : '○ ') + x] })));
  }
  if (k.keys.length) {
    rows.push(Text({ key: 'sp2', children: [' '] }));
    rows.push(Text({ key: 'keys', color: 'warning', wrap: 'wrap', children: ['Needs a key: ' + k.keys.join(', ')] }));
    rows.push(Text({ key: 'keys2', dimColor: true, wrap: 'wrap', children: ['Add it in AgentWorks › People › Recommended. The value stays there and never shows in this chat.'] }));
  }
  rows.push(Text({ key: 'sp3', children: [' '] }));
  const isDirectConnect = k.kind === 'connect_app' && k.state !== 'available';
  if (isDirectConnect) {
    rows.push(Button({ key: 'set', label: kitConnecting ? 'Opening sign-in…' : 'Connect', onPress: () => connectApp($, k, crewId) }));
    if (kitConnectNotice) {
      rows.push(Text({ key: 'set2', color: 'success', wrap: 'wrap', children: [kitConnectNotice] }));
    } else if (kitConnectError) {
      rows.push(Text({ key: 'set2', color: 'warning', wrap: 'wrap', children: [kitConnectError] }));
      rows.push(Button({ key: 'set-fallback', label: 'Ask Claude to help connect', plain: true, onPress: () => fillKit($, k) }));
    } else {
      rows.push(Text({ key: 'set2', dimColor: true, wrap: 'wrap', children: ['Opens sign-in in your browser.'] }));
    }
  } else {
    rows.push(Button({ key: 'set', label: kitActionLabel(k), onPress: () => fillKit($, k) }));
    rows.push(Text({ key: 'set2', dimColor: true, wrap: 'wrap', children: [kitSubmitted ? 'Sent to your chat.' : kitFilled ? 'Added to your prompt box. Press Enter to send it.' : 'Sends this to your chat (or fills your prompt box if this host requires Enter).'] }));
  }
  return rows;
}

function renderAgent($, e, v) {
  const { Box, Text, Button } = $.ui.resolve(e);
  const rows = [Button({ key: 'back', label: '‹ People', plain: true, onPress: () => backToTeam($) })];
  if (v.busy) {
    rows.push(Text({ key: 'opening', dimColor: true, children: ['Opening ' + v.name + '…'] }));
    return rows;
  }
  const d = v.data;
  if (!d || d.failed || !d.agent) {
    rows.push(Text({ key: 'err', weight: 'semibold', children: ['Couldn’t open ' + v.name + '.'] }));
    rows.push(Text({ key: 'err2', dimColor: true, wrap: 'wrap', children: ['It may have left this project. Go back and press Refresh.'] }));
    return rows;
  }
  const a = d.agent;
  const r = v.row || {};
  const isAITeammate = a.kind === 'ai_teammate';
  const accessLabel = ACCESS_LABEL[a.access] || r.access || '';
  rows.push(Text({ key: 'name', weight: 'semibold', children: [clean(a.name, 60)] }));
  rows.push(Text({ key: 'meta', dimColor: true, wrap: 'wrap', children: [
    isAITeammate
      ? [a.mine ? 'Your AI Teammate' : (a.person ? clean(a.person, 40) + '’s AI Teammate' : 'AI Teammate'), accessLabel, a.project ? clean(a.project, 60) : ''].filter(Boolean).join(' · ')
      : (a.mine ? 'Your agent' : (clean(a.person, 40) || 'Teammate') + '’s agent') + ' · ' + statusLine(a),
  ] }));
  if (r.cli) rows.push(Text({ key: 'cli', dimColor: true, wrap: 'wrap', children: ['Runs on ' + cliTag(r.cli) + (r.model ? ' · ' + r.model : '')] }));
  const purpose = clean(a.purpose || r.purpose, 300);
  if (purpose) rows.push(Text({ key: 'purpose', wrap: 'wrap', children: [purpose] }));
  rows.push(Text({ key: 'sp', children: [' '] }));
  const examples = (a.examples && a.examples.length ? a.examples : r.examples) || [];
  if (isAITeammate && examples.length) {
    rows.push(Text({ key: 'ex-h', weight: 'semibold', children: ['Suggested questions'] }));
    examples.slice(0, 5).forEach((ex, i) => rows.push(Button({ key: 'ex-' + i, label: clean(ex, 160) + ' ›', plain: true, onPress: () => useInChat($, d, ex) })));
    rows.push(Text({ key: 'sp-ex', children: [' '] }));
  }
  (a.messages || []).forEach((m, i) => rows.push(Box({ key: 'm' + i, flexDirection: 'column', marginBottom: 1, children: [
    Text({ weight: m.role === 'user' ? undefined : 'semibold', dimColor: m.role === 'user', children: [m.role === 'user' ? (a.mine ? 'You' : 'Asked') : clean(a.name, 40)] }),
    ...chatLines(m.text).map((line, j) => Text({ key: 'l' + j, wrap: 'wrap', dimColor: line.dim, children: [line.text] })),
  ] })));
  if (a.doing) rows.push(Box({ key: 'doing', flexDirection: 'column', children: [
    Text({ dimColor: true, children: ['Working on'] }),
    Text({ wrap: 'wrap', children: [clean(a.doing, 200)] }),
  ] }));
  if (a.last) rows.push(Box({ key: 'last', flexDirection: 'column', children: [
    Text({ dimColor: true, children: ['Last message'] }),
    Text({ wrap: 'wrap', children: [clean(a.last, 600)] }),
  ] }));
  if ((a.messages || []).length) rows.push(Text({ key: 'count', dimColor: true, children: ['Last ' + a.messages.length + ' messages'] }));
  else if (a.note === 'open_in_app' && (a.doing || a.last)) rows.push(Text({ key: 'note', dimColor: true, wrap: 'wrap', children: ['Open it in AgentWorks to see the whole chat.'] }));
  else if (a.mine && a.note === 'open_in_app') rows.push(Text({ key: 'note', dimColor: true, wrap: 'wrap', children: ['Couldn’t read this chat from your Mac just now. Press ‹ People and open it again, or open it in AgentWorks.'] }));
  else rows.push(Text({ key: 'note', dimColor: true, wrap: 'wrap', children: [NOTE[a.note] || 'No messages to show yet.'] }));
  rows.push(Text({ key: 'sp2', children: [' '] }));
  rows.push(Button({ key: 'use', label: isAITeammate ? 'Ask in this chat' : 'Use in this chat', onPress: () => useInChat($, d) }));
  rows.push(Text({ key: 'use2', dimColor: true, wrap: 'wrap', children: [v.used ? 'Added to your prompt box. Edit it or press Enter.' : (isAITeammate ? 'Puts an ask line in your prompt box. You press Enter.' : 'Puts a short note about this chat in your prompt box. You press Enter.')] }));
  if (a.can_fork) {
    rows.push(Text({ key: 'sp3', children: [' '] }));
    rows.push(Button({ key: 'fork', label: v.fork === 'working' ? 'Starting the copy…' : v.fork === 'done' ? 'Copying to your Mac' : 'Fork to my Mac', onPress: () => forkToMac($, d) }));
    if (v.fork === 'done') rows.push(Text({ key: 'fork2', color: 'success', wrap: 'wrap', children: ['Copy started. AgentWorks on your Mac shows its progress and adds the agent when it’s ready.'] }));
    else if (v.forkError) rows.push(Text({ key: 'fork2', dimColor: true, wrap: 'wrap', children: [v.forkError] }));
    else rows.push(Text({ key: 'fork2', dimColor: true, wrap: 'wrap', children: ['Copies this agent and its chat into your own AgentWorks on your Mac.'] }));
  }
  return rows;
}

export function registerTeam(on) {
  on('command.run', { command: 'team' }, onTeamCommand);
  on('ui.close', onPaneClose);
  on('ui.render', { component: 'Pane' }, renderTeam);
}
