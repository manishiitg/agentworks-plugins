// #3357 Team pane: what is waiting for this chat and who is around in its Team.
// It only shows what the AgentWorks app returns for this exact attached session
// (agentworks plugin team-pane); it never answers or sends anything. Pressing an agent or
// an AI Teammate puts "Ask <name>: " in the prompt box; the person finishes it and presses Enter.
// #3393 Team kit: the person's Team setups (state from the app); "Set this up" only fills the
// prompt box, the agent does the setup with the Team setup tools after the person presses Enter.
// Refreshes at session start, turn end and on Refresh, never on a timer.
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

export async function refreshTeam($) {
  if (!open) return;
  const request = ++revision;
  busy = true;
  $.ui.invalidate('ui.render');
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

async function readPane($, extra, timeoutMs) {
  try {
    const result = await $.process.run(['agentworks', 'plugin', 'team-pane', 'claude', ...extra], { timeoutMs: timeoutMs || (extra.length ? 20000 : 6000) });
    const line = result.exitCode === 0 ? result.stdout.trim() : '';
    if (line.startsWith('{') && line.length < 512 * 1024) return JSON.parse(line);
  } catch { /* shown as "couldn't reach the app" */ }
  return { failed: true };
}

// One Recommended item opened in the pane, or null.
let kitId = null;
let kitFilled = false;
let kitSubmitted = false;
let kitConnecting = false;
let kitConnectNotice = '';
let kitConnectError = '';
let kitSteps = false; // Recommended's Team setup steps fold, closed by default
// People folds: each person's agents, your own agents and each parent's workers; keyed by group and agent, closed by default.
const treeOpen = {};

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

const ACCESS_LABEL = { collaborate: 'Collaborate', view: 'View', ask: 'Ask' };

// A chat that was named from a pasted system block shows as plain "Chat", never the block's text.
function agentName(name) {
  const n = clean(name, 60);
  return !n || n.startsWith('[AGENTWORKS') ? 'Chat' : n;
}

// Recommended is to-dos only (owner, 22 Dec): what is still to set up, then the project's Team setup steps folded into
// one line. Ready-to-use and done items are not listed; keys have their own section.
function kitRows($, rows, kit, Box, Text, Button, heading) {
  const todo = kit.filter(k => k.kind !== 'step' && k.state !== 'done' && k.state !== 'available');
  const steps = kit.filter(k => k.kind === 'step' && k.state !== 'done');
  rows.push(heading('Recommended', todo.length ? todo.length + ' to do' : undefined));
  const row = k => Box({ key: 'kit-' + k.id, flexDirection: 'row', columnGap: 1, children: [
    Text({ color: (k.state === 'key' || k.state === 'update') ? 'warning' : undefined, dimColor: k.state === 'none', children: [KIT_MARK[k.state] || '○'] }),
    Button({ key: 'kit-open-' + k.id, label: k.title + ' ›', plain: true, onPress: () => { kitId = k.id; resetKitActionState(); $.ui.invalidate('ui.render'); } }),
    ...(kitRowTag(k) ? [Text({ dimColor: true, wrap: 'truncate-end', children: [kitRowTag(k)] })] : []),
  ] });
  todo.forEach(k => rows.push(row(k)));
  if (!todo.length) rows.push(Text({ key: 'kit-none', dimColor: true, children: ['Nothing to set up.'] }));
  if (steps.length) {
    rows.push(Button({ key: 'kit-fold-steps', label: (kitSteps ? '▾ ' : '▸ ') + count(steps.length, 'Team setup step', 'Team setup steps'), plain: true, onPress: () => { kitSteps = !kitSteps; $.ui.invalidate('ui.render'); } }));
    if (kitSteps) steps.forEach(k => rows.push(row(k)));
  }
}

export function teamSections(d) {
  if (!d || d.failed) return { notice: ['Couldn’t reach the AgentWorks app.', 'Open the AgentWorks app on this Mac, then press Refresh. Your chat keeps working meanwhile.'], aiTeammates: [] };
  if (!d.attached) return { notice: ['This chat isn’t connected to AgentWorks.', 'Ask your agent to connect this chat to AgentWorks. Then the people and agents in your project show here.'], aiTeammates: [] };
  const aiTeammates = (d.ai_teammates || []).map(a => ({
    id: String(a.id || ''), mine: !!a.mine, name: clean(a.name, 60), person: clean(a.person, 40), project: clean(a.project, 60),
    access: ACCESS_LABEL[a.access] || 'Ask', online: a.online !== false, purpose: clean(a.purpose, 300),
    address: clean(a.address, 120), examples: (a.examples || []).slice(0, 5).map(x => clean(x, 160)).filter(Boolean),
    icon: clean(a.icon, 8),
  }));
  // The person's Slack Watchers (#9823): what each watches and whether it is on.
  const watchers = (d.watchers || []).map(w => ({ id: String(w.id || ''), name: clean(w.name, 80), where: clean(w.where, 80), project: clean(w.project, 60), on: !!w.on }))
    .filter(w => w.name);
  const allKit = (d.kit || []).map(k => ({
    id: String(k.id || ''), kind: clean(k.kind, 32), keyMode: clean(k.key_mode, 16),
    title: clean(k.title, 160), purpose: clean(k.purpose, 200),
    provenance: clean(k.provenance, 24), state: KIT_STATE[k.state] ? k.state : 'none',
    action: clean(k.action, 24), prompt: clean(k.prompt, 320),
    localCopy: !!k.local_copy, localPath: clean(k.local_path, 240),
    steps: (k.steps || []).slice(0, 12).map(x => clean(x, 200)), done: Number(k.done) || 0, keys: (k.keys || []).slice(0, 12).map(x => clean(x, 80)),
  })).sort((x, y) => Number(x.state === 'done') - Number(y.state === 'done'));
  // Keys have their own section above Recommended (owner, 21 Dec: keys and Watchers matter more than to-dos).
  const keys = allKit.filter(k => k.kind === 'secret');
  const kit = allKit.filter(k => k.kind !== 'secret');
  // Watchers come after the Slack login (owner, 22 Dec): the section shows once Slack is connected or a Watcher exists.
  const slackReady = allKit.some(k => k.kind === 'connect_app' && /slack/i.test(k.title) && k.state === 'available');
  const server = clean(d.server, 120);
  const crewId = clean(d.crew_id, 120);
  const orgTeams = (d.org_teams || []).map(t => clean(t, 60)).filter(Boolean);
  const projects = (d.projects || []).map(p => ({
    id: String(p.id || ''), name: clean(p.name, 80), team: clean(p.team, 60),
    thisFolder: !!p.this_folder, mine: !!p.mine, online: Number(p.online) || 0,
  })).filter(p => p.id || p.name);
  if (!d.crew_name) return { orgView: true, server, crewId, orgTeams, projects, aiTeammates, kit, keys, watchers, slackReady };
  if (!d.team_on) return { server, crewId, notice: [clean(d.crew_name, 80) + ' isn’t shared.', 'The project’s owner shares it in AgentWorks.'], aiTeammates, kit, keys, watchers, slackReady };
  if (!d.in_team) return { server, crewId, notice: ['This agent isn’t shared with everyone in this project.', 'Ask your agent to share this chat with the team (or share it from the People page in AgentWorks) to see everyone here.'], aiTeammates, kit, keys, watchers, slackReady };
  // Grouped by Team member like the Team panel: you first, then teammates in order.
  const groups = [];
  const group = key => {
    let g = groups.find(x => x.key === key);
    if (!g) groups.push(g = { key, who: key === 'mine' ? 'You' : key.slice(2), agents: [] });
    return g;
  };
  for (const a of d.agents || []) {
    const g = group(a.mine ? 'mine' : 'p:' + (clean(a.person, 40) || 'Teammate'));
    g.agents.push({ id: String(a.id || ''), name: agentName(a.name), mine: !!a.mine, person: a.mine ? '' : g.who, address: clean(a.address, 120), online: !!a.online, line: statusLine(a),
      cli: clean(a.cli, 40), model: clean(a.model, 60), purpose: clean(a.purpose, 300),
      icon: clean(a.icon, 8), ai: !!a.ai_teammate, parent: a.parent ? agentName(a.parent) : '', worker: !!a.worker });
  }
  // Each teammate's own dot: active now or not, the Team tab's people dot (you are not listed). A teammate with no
  // shared agent still shows as a person, so "2 people online" never sits next to "only your agents" (owner, 21 Dec).
  for (const p of d.people || []) {
    if (!clean(p.name, 40)) continue;
    Object.assign(group('p:' + clean(p.name, 40)), { personOnline: !!p.online, personLine: clean(p.line, 80) });
  }
  const peopleOnline = (d.people || []).filter(p => p.online).length;
  // Teammates first (active ones on top); your own agents last, folded into one line that opens as a tree.
  const rank = g => (g.key === 'mine' ? 2 : g.personOnline ? 0 : 1);
  groups.sort((x, y) => rank(x) - rank(y));
  // Online first; chats still named automatically (a trailing 8-character ID) go last.
  const autoNamed = a => Number(/-[0-9a-f]{8}$/i.test(a.name));
  for (const g of groups) g.agents.sort((x, y) => autoNamed(x) - autoNamed(y) || Number(y.online) - Number(x.online));
  return { crew: clean(d.crew_name, 80), crewId, server, groups, peopleOnline, kit, keys, watchers, slackReady, aiTeammates };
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
const WATCH_PROMPT = 'Set up a Slack Watcher: watch the Slack channel ';

// Puts a starting line in the prompt box for the person to finish; nothing is sent for them.
async function fillPrompt($, text) {
  try { await $.prompt.fill({ text, mode: 'append' }); } catch { /* the prompt box is not available here */ }
}

// A small mark per program, so a long list shows at a glance which agent runs on what.
// Names match whatever case the app sends ("claude" and "Claude Code" are both Claude).
const CLI_MARK = { claude: ['✳', 'Claude'], codex: ['◎', 'Codex'], cursor: ['▲', 'Cursor'], muse: ['◆', 'Muse'], pi: ['π', 'Pi'], antigravity: ['✦', 'Antigravity'] };
export function cliTag(cli) {
  const name = String(cli || '').trim().replace(/ code$/i, '');
  if (!name) return '';
  const known = CLI_MARK[name.toLowerCase()];
  return known ? known[0] + ' ' + known[1] : '• ' + name;
}

// Pressing an agent or AI Teammate starts an ask in the prompt box; nothing is sent for the person. The line says
// whose agent it is, and carries its address when another listed agent has the same name, so the ask can't go to the
// wrong one.
export function askLine(a, listed) {
  const same = listed.some(b => b.name.toLowerCase() === a.name.toLowerCase() && b.address !== a.address && (a.mine || b.person === a.person));
  return 'Ask ' + (a.mine || !a.person ? '' : a.person + '’s ') + a.name + (same && a.address ? ' (' + a.address + ')' : '') + ': ';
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

// /agentworks is the one AgentWorks command (#9825, #9828), registered by this plugin: on its own (or /agentworks
// team) it opens the side pane, and /agentworks chip off|on hides or shows the chip above the chat box in every chat on
// this Mac (/agentworks chip alone switches it).
export async function registerAgentworksCommand($) {
  try {
    await $.command.register({ name: 'agentworks', description: 'Open the AgentWorks side pane: AI Teammates, keys, Watchers, people and what to set up. /agentworks chip off|on hides or shows the AgentWorks chip.', argumentHint: '[chip off|on]' });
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
  const kitOpen = kitId ? [...(s.kit || []), ...(s.keys || [])].find(k => k.id === kitId) : null;
  const drawn = [kitOpen ? 'kit:' + kitOpen.id : '', s.orgView ? 'org' : 'team', treeOpen.projects ? 'projects' : '', readAt].join('|');
  if (drawn !== screenKey) {
    screenKey = drawn;
    screenAt = Date.now();
  }
  if (kitOpen) return Box({ flexDirection: 'column', paddingX: 1, children: renderKit($, e, kitOpen, s.crewId) });
  if (busy && !data) rows.push(Text({ key: 'loading', dimColor: true, children: ['Loading your project…'] }));
  else {
    const gap = key => rows.push(Text({ key: 'sp-' + key, children: [' '] }));
    const fold = (key, label) => Button({ key, label: (treeOpen[key] ? '▾ ' : '▸ ') + label, plain: true, onPress: () => { treeOpen[key] = !treeOpen[key]; $.ui.invalidate('ui.render'); } });
    // Pressing a name starts an ask in the prompt box (owner, 22 Dec); there is no chat view in the pane.
    const listed = [...(s.aiTeammates || []), ...(s.groups || []).flatMap(g => g.agents)];
    const askButton = (key, a) => Button({ key, label: a.name + ' ›', plain: true, onPress: () => fillPrompt($, askLine(a, listed)) });
    // AI Teammates with their own icon (#9823): they belong to the person's org/Teams, so they show before joining too.
    const aiRows = () => {
      if (!s.aiTeammates || !s.aiTeammates.length) return;
      rows.push(heading('AI Teammates', s.aiTeammates.length));
      s.aiTeammates.forEach((a, i) => rows.push(Box({ key: 'ai-' + i, flexDirection: 'row', columnGap: 1, children: [
        ...(a.online ? [] : [Text({ dimColor: true, children: ['○'] })]),
        Text({ children: [a.icon || AI_ICON] }),
        askButton('ai-ask-' + i, a),
        Text({ dimColor: true, wrap: 'truncate-end', children: [[a.mine ? 'Yours' : a.person, a.access].filter(Boolean).join(' · ')] }),
      ] })));
      gap('ai');
    };
    // Org keys: their own section, only when there are some.
    const keysRows = () => {
      if (!s.keys || !s.keys.length) return;
      rows.push(heading('Keys', s.keys.length));
      s.keys.forEach(k => rows.push(Box({ key: 'key-' + k.id, flexDirection: 'row', columnGap: 1, children: [
        Text({ children: ['🔑'] }),
        Button({ key: 'key-open-' + k.id, label: k.title + ' ›', plain: true, onPress: () => { kitId = k.id; resetKitActionState(); $.ui.invalidate('ui.render'); } }),
        Text({ dimColor: true, wrap: 'truncate-end', children: [kitRowTag(k)] }),
      ] })));
      gap('keys');
    };
    // Slack Watchers come after the Slack login (owner, 22 Dec): hidden until Slack is connected or a Watcher exists.
    const watcherRows = () => {
      const watchers = s.watchers || [];
      if (!s.slackReady && !watchers.length) return;
      rows.push(heading('Watchers', watchers.length || undefined));
      watchers.forEach(w => rows.push(Box({ key: 'watch-' + w.id, flexDirection: 'row', columnGap: 1, children: [
        Text({ color: w.on ? 'success' : undefined, dimColor: !w.on, children: [w.on ? '●' : '○'] }),
        Text({ wrap: 'truncate-end', children: [w.name] }),
        Text({ dimColor: true, wrap: 'truncate-end', children: [[w.where !== w.name ? w.where : '', w.project, w.on ? '' : 'paused'].filter(Boolean).join(' · ')] }),
      ] })));
      if (s.slackReady) rows.push(Button({ key: 'watch-new', label: '+ Watch a Slack channel', plain: true, onPress: () => fillPrompt($, WATCH_PROMPT) }));
      gap('watch');
    };
    // One agent line, nested like the app's left menu: a parent's fold arrow comes first, workers show as ↳.
    // Only an offline agent gets a mark (○); online is the normal case.
    const agentRows = (g, node, depth) => {
      const a = node.agent;
      const key = g.key + '|' + (a.id || a.name);
      const kids = node.children;
      const under = kids.length ? (kids.every(k => k.agent.worker) ? count(kids.length, 'worker', 'workers') : count(kids.length, 'agent', 'agents') + ' under it') : '';
      const tag = [cliTag(a.cli), a.line && a.line !== 'Idle' ? a.line : '', under].filter(Boolean).join(' · ');
      rows.push(Box({ key: 'agent-' + key, flexDirection: 'row', columnGap: 1, children: [
        Text({ dimColor: true, children: ['  '.repeat(depth + 1) + (depth ? '↳' : '')] }),
        ...(kids.length ? [Button({ key: 'tree-' + key, label: treeOpen['tree-' + key] ? '▾' : '▸', plain: true, onPress: () => { treeOpen['tree-' + key] = !treeOpen['tree-' + key]; $.ui.invalidate('ui.render'); } })] : []),
        ...(a.online ? [] : [Text({ dimColor: true, children: ['○'] })]),
        ...(a.icon || a.ai ? [Text({ children: [a.icon || AI_ICON] })] : []),
        askButton('ask-' + key, a),
        ...(tag ? [Text({ dimColor: true, wrap: 'truncate-end', children: [tag] })] : []),
      ] }));
      if (treeOpen['tree-' + key]) kids.forEach(k => agentRows(g, k, Math.min(depth + 1, 4)));
    };
    // People: one line per teammate and one for your own agents; each opens into its agent tree.
    const peopleRows = () => {
      rows.push(heading('People'));
      const teammates = s.groups.filter(g => g.key !== 'mine');
      if (!teammates.length) rows.push(Text({ key: 'h-People-none', dimColor: true, children: ['You’re the only person in this project so far.'] }));
      teammates.forEach(g => {
        rows.push(Box({ key: 'who-' + g.key, flexDirection: 'row', columnGap: 1, children: [
          Text({ color: g.personOnline ? 'success' : undefined, dimColor: !g.personOnline, children: [g.personOnline ? '◉' : '◌'] }),
          Text({ weight: 'semibold', children: [g.who] }),
          Text({ dimColor: true, wrap: 'truncate-end', children: [g.personLine || (g.personOnline ? 'Active now' : 'Away')] }),
          ...(g.agents.length ? [fold('who-' + g.key, count(g.agents.length, 'agent', 'agents'))] : []),
        ] }));
        if (treeOpen['who-' + g.key]) agentTree(g.agents).forEach(n => agentRows(g, n, 0));
      });
      const mine = s.groups.find(g => g.key === 'mine');
      if (mine) {
        rows.push(Box({ key: 'who-mine-row', flexDirection: 'row', columnGap: 1, children: [
          Text({ weight: 'semibold', children: ['Your agents'] }),
          fold('who-mine', String(mine.agents.length)),
        ] }));
        if (treeOpen['who-mine']) agentTree(mine.agents).forEach(n => agentRows(mine, n, 0));
      }
      gap('people');
    };
    const recommendedRows = () => {
      if (s.kit && s.kit.length) kitRows($, rows, s.kit, Box, Text, Button, heading);
    };
    // Projects this chat can join (owner, 22 Dec: twenty Join buttons filled the pane). The project this folder belongs
    // to shows with its Join button; the rest fold into one line, the person's own first, then those shared with them.
    const projectRows = () => {
      const projects = s.projects || [];
      rows.push(heading('Join a project'));
      if (joinError) rows.push(Text({ key: 'join-err', color: 'warning', wrap: 'wrap', children: [joinError] }));
      if (!projects.length) {
        rows.push(Text({ key: 'proj-0', dimColor: true, wrap: 'wrap', children: ['Not in a shared project yet. Ask your agent to join a project when you’re ready.'] }));
        return;
      }
      rows.push(Text({ key: 'join-hint', dimColor: true, wrap: 'wrap', children: ['Optional. Joining adds this chat to the project so its team can ask it.'] }));
      const row = p => {
        const id = p.id || p.name;
        const meta = [
          p.thisFolder ? 'this folder' : '',
          p.team && p.team.toLowerCase() !== p.name.toLowerCase() ? p.team : '',
          p.online ? count(p.online, 'agent', 'agents') + ' online' : '',
        ].filter(Boolean).join(' · ');
        // The name is plain text; only the separate Join button joins, so reading or scrolling the list never does.
        rows.push(Box({ key: 'proj-' + id, flexDirection: 'row', columnGap: 1, children: [
          Text({ wrap: 'truncate-end', children: [p.name] }),
          ...(meta ? [Text({ dimColor: true, wrap: 'truncate-end', children: [meta] })] : []),
          Button({ key: 'join-' + id, label: joiningId === id ? 'Joining…' : 'Join', onPress: () => joinProject($, p, drawn) }),
        ] }));
      };
      projects.filter(p => p.thisFolder).forEach(row);
      const others = projects.filter(p => !p.thisFolder);
      if (!others.length) return;
      rows.push(fold('projects', others.length < projects.length ? count(others.length, 'more project', 'more projects') : count(others.length, 'project', 'projects')));
      if (!treeOpen.projects) return;
      const mine = others.filter(p => p.mine);
      const shared = others.filter(p => !p.mine);
      [['Your projects', mine], ['Shared with you', shared]].forEach(([label, list]) => {
        if (!list.length) return;
        if (mine.length) rows.push(Text({ key: 'proj-h-' + label, dimColor: true, children: [label] }));
        list.forEach(row);
      });
    };
    if (s.orgView) {
      rows.push(Text({ key: 'org-h', weight: 'semibold', wrap: 'wrap', children: [s.server ? 'Connected to ' + s.server : 'Connected to AgentWorks'] }));
      if (s.orgTeams && s.orgTeams.length) {
        rows.push(Text({ key: 'org-teams', dimColor: true, wrap: 'wrap', children: ['Teams: ' + s.orgTeams.join(', ')] }));
      }
      gap('org');
      aiRows();
      keysRows();
      watcherRows();
      if (s.kit && s.kit.length) {
        recommendedRows();
        gap('okit');
      }
      projectRows();
    } else if (s.notice) {
      rows.push(Text({ key: 'n1', weight: 'semibold', wrap: 'wrap', children: [s.notice[0]] }));
      rows.push(Text({ key: 'n2', dimColor: true, wrap: 'wrap', children: [s.notice[1]] }));
      if (s.keys) {
        gap('notice');
        aiRows();
        keysRows();
        watcherRows();
        recommendedRows();
      }
    } else {
      aiRows();
      keysRows();
      watcherRows();
      peopleRows();
      if (!s.kit.length) {
        rows.push(heading('Recommended'));
        rows.push(Text({ key: 'k0', dimColor: true, wrap: 'wrap', children: ['Nothing is recommended in this project yet. Its owner adds setups in AgentWorks › People › Recommended.'] }));
      } else recommendedRows();
    }
  }
  rows.push(Text({ key: 'sp3', children: [' '] }));
  rows.push(Box({ key: 'foot', flexDirection: 'row', columnGap: 2, children: [
    Button({ key: 'refresh', label: busy ? 'Refreshing…' : 'Refresh', plain: true, onPress: () => refreshTeam($) }),
    ...(data && data.attached && !data.failed ? [Button({ key: 'chip', label: chipSaving ? 'Saving…' : data.chip_hidden ? 'Show chip above chat box' : 'Hide chip', plain: true, onPress: () => setChip($, !!data.chip_hidden) })] : []),
    Text({ dimColor: true, wrap: 'truncate-end', children: [[stale ? 'Couldn’t refresh' : '', readAt ? 'Updated ' + ago(new Date(readAt).toISOString()) : '', !s.orgView && s.server ? s.server : ''].filter(Boolean).join(' · ')] }),
  ] }));
  return Box({ flexDirection: 'column', paddingX: 1, children: rows });
}

function renderKit($, e, k, crewId) {
  const { Box, Text, Button } = $.ui.resolve(e);
  const rows = [Button({ key: 'back', label: '‹ Back', plain: true, onPress: () => { kitId = null; resetKitActionState(); $.ui.invalidate('ui.render'); } })];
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

export function registerTeam(on) {
  on('command.run', { command: 'agentworks' }, onAgentworksCommand);
  on('ui.close', onPaneClose);
  on('ui.render', { component: 'Pane' }, renderTeam);
}
