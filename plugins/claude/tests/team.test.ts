import { expect, test } from 'claude-code/testing';
import { chipLabel } from '../hooks/status.js';
import { askLine, readLine } from '../hooks/team.js';

const at = new Date(Date.now() - 12 * 60000).toISOString();
const PANE = JSON.stringify({
  attached: true, crew_name: 'Example Crew', team_on: true, in_team: true, crew_id: 'proj-1',
  share_targets: [{ id: 'proj-1', name: 'Example Crew (this project)' }, { id: 'company', name: 'Whole organization' }],
  kit: [
    { id: 'secret:API_KEY', kind: 'secret', key_mode: 'open', title: 'API_KEY', state: 'available', provenance: 'team' },
    { id: 'skill:release', kind: 'skill', slug: 'release', title: 'Release notes', state: 'done', provenance: 'team', commands: ['aw-release-notes'] },
    { id: 'plugin:lint', kind: 'plugin', title: 'Lint kit', state: 'done', provenance: 'org', commands: ['lint-js', 'lint-css'] },
    { id: 'plugin:ops', kind: 'plugin', title: 'Ops hooks', state: 'none', provenance: 'org', scripts: true, prompt: 'Review and install the plugin “Ops hooks”.' },
    // An older server still lists these; the pane doesn't show them.
    { id: 'org_app:Slack', kind: 'connect_app', title: 'Slack', state: 'none', provenance: 'org' },
    { id: 'step-1', kind: 'step', title: 'Run the app locally', state: 'none', prompt: 'Set up “Run the app locally” from “Shared with this project”.' },
  ],
  people: [{ name: 'Owner', online: true }, { name: 'Bob', online: true }],
  agents: [
    { id: 'a-own', mine: true, name: 'my-helper', kind: 'agent', online: false },
    { id: 'a-own2', mine: true, name: '[AGENTWORKS CONVERSATION CONTINUITY] Continue', kind: 'agent', online: true },
    { id: 'a-1', name: 'reviewer', person: 'Owner', kind: 'agent', online: true, activity: 'running' },
    { id: 'b-0', name: 'claude-ai-work-1a2b3c4d', person: 'Bob', kind: 'agent', online: true },
    { id: 'b-1', name: 'builder', person: 'Bob', kind: 'agent', online: true, cli: 'claude' },
    { id: 'b-2', name: 'tester', person: 'Bob', kind: 'agent', online: false, cli: 'Codex', parent: 'builder', worker: true },
  ],
  team_chats: { reason: 'ready', chats: [
    { id: 'proj-1:c1', name: 'Slow nightly import', person: 'Bob', project: 'Imports', at, working: true },
    { id: 'proj-1:c2', name: 'Checkout page', person: 'Alice', project: 'Web shop', at },
    { id: 'proj-1:c3', name: 'Price list', person: 'Alice', project: 'Sales', at },
    { id: 'proj-1:c4', name: 'Refund emails', person: 'Alice', project: 'Web shop', at },
  ] },
  ai_teammates: [
    { id: 'ai:p-priv:deploy', name: 'Deploy Helper', person: 'Alice', project: 'Release Space', access: 'collaborate', online: true, address: 'agent:alice/chat-1234', icon: '🚀' },
  ],
});

// #9972, #10433 (owner, 23 Dec): one rule in the whole pane, pressing a name starts the message box and sends nothing.
// It shows three things: who to ask, the team's work, and skills and keys.
test('side pane: Ask, Team’s work, Skills and keys; a name fills the message box and sends nothing', async ($, on) => {
  const runs: string[] = [];
  const filled: string[] = [];
  const submitted: string[] = [];
  on('process.run', ($, e) => {
    const argv = JSON.stringify(e);
    runs.push(argv);
    const reply = argv.includes('--shareable') ? { skills: [{ name: 'deploy-checks', status: 'new' }, { name: 'house-style', status: 'changed', by: 'Alice' }, { name: 'my-notes', status: 'shared', by: 'Owner', stop: true }] }
      : argv.includes('--share') ? { shared: true, name: 'deploy-checks' } : argv.includes('--unshare') ? { unshared: true, name: 'my-notes' } : null;
    return { value: { exitCode: 0, stdout: reply ? JSON.stringify(reply) : argv.includes('team-pane') ? PANE : '', stderr: '' } };
  });
  on('env.get', () => ({ value: '0' }));
  on('session.id', () => ({ value: 'session-1' }));
  on('command.register', () => ({ value: undefined }));
  on('ui.open', () => ({ value: { isPlaced: true } }));
  on('ui.invalidate', () => ({ value: undefined }));
  on('session.start', ($, e) => e);
  on('command.run', () => ({}));
  on('prompt.fill', ($, e) => { filled.push(String(e.text)); return { isFilled: true }; });
  on('prompt.submit', ($, e: any) => { submitted.push(String(e.text)); return { text: e.text }; });
  await $.session.start({ cwd: '/tmp' });
  await $.command.run({ command: 'agentworks', args: '' });
  for (const surface of ['terminal', 'desktop'] as const) {
    const pane = await $.ui.mount({ plugin: 'agentworks', component: 'Pane', requestId: 'agentworks-team', surface,
      props: { title: 'AgentWorks People', isFocused: false, bodyColumns: 48, placement: 'dock' }, viewport: { columns: 140, rows: 40 } });
    const sees = async (type: 'Text' | 'Button', ...texts: string[]) => { for (const text of texts) expect(await pane.find({ type, text })).toBeDefined(); };
    const gone = async (type: 'Text' | 'Button', ...texts: string[]) => { for (const text of texts) expect(await pane.find({ type, text })).toBeUndefined(); };
    const press = async (key: string) => { await pane.press({ key }); await new Promise(r => setTimeout(r, 20)); await pane.redraw(); };
    await sees('Text', 'Ask', 'Team’s work', 'Skills and keys', 'Example Crew');
    // A skill with scripts waits for a review. Slack and Team setups are in AgentWorks.
    await sees('Text', 'Organization · has scripts, review it first');
    await sees('Button', 'Ops hooks ›');
    await gone('Text', 'Slack', 'Run the app locally', 'Join a project');
    await gone('Button', 'Connect', 'Set up', 'Skip');
    // The newest three chats, with who and where; the rest fold.
    await sees('Button', 'What did my team work on today?', 'Has anyone on my team already worked on this?', 'Slow nightly import ›', 'Checkout page ›', 'Price list ›', '▸ 1 more from this week');
    await sees('Text', 'Bob · Imports ·', 'working now', 'Alice · Web shop · 12 min ago');
    await gone('Button', 'Refund emails ›');
    // One row for each slash command, by the name it really has here.
    await sees('Button', 'aw-release-notes ›', 'lint-js ›', 'lint-css ›', 'Share a skill');
    await gone('Button', 'Lint kit ›', 'Install');
    await sees('Button', 'API_KEY ›', 'Deploy Helper ›', 'reviewer ›', 'builder ›', '▸ Your agents (2)');
    await gone('Button', 'tester ›', 'my-helper ›');
    await press('kids-ask-b-1');
    await sees('Button', 'tester ›');
    await press('kids-ask-b-1');
    const before = runs.length;
    for (const [key, text] of [
      ['ask-b-1', 'Ask Bob’s builder: '], ['ai-ai:p-priv:deploy', 'Ask Alice’s Deploy Helper: '], ['skill-aw-release-notes', '/aw-release-notes '],
      ['key-secret:API_KEY', 'Use the AgentWorks key API_KEY to '], ['question-0', 'What did my team work on today?'],
      ['work-proj-1:c1', 'Read Bob’s chat “Slow nightly import” and tell me '], ['skill-plugin:ops', 'Review and install the plugin “Ops hooks”.'],
    ]) {
      await press(key);
      expect(filled.at(-1)).toBe(text);
    }
    expect(runs.length).toBe(before);
    // Share a skill: nothing is shared until a skill is picked and Share is pressed.
    const sharedBefore = runs.filter(r => r.includes('"--share"')).length;
    await press('share');
    await sees('Button', '○ deploy-checks', '● Example Crew (this project)', '○ Whole organization');
    await sees('Text', 'New', 'Changed · shared by Alice', 'Pick a skill first.');
    await press('pick-deploy-checks');
    await press('who-company');
    expect(runs.filter(r => r.includes('"--share"')).length).toBe(sharedBefore);
    await press('share-now');
    expect(runs.at(-2) + runs.at(-1)).toContain('"--share","deploy-checks","--with","company"');
    await sees('Text', 'Shared /deploy-checks', 'Everyone in your organization gets it in the next Claude chat. Nobody installs anything.');
    await press('done');
    // Stop sharing shows only for one the server lets this person remove.
    await press('share');
    await press('pick-house-style');
    await gone('Button', 'Stop sharing');
    await press('pick-my-notes');
    await press('unshare');
    expect(runs.some(r => r.includes('"--unshare","my-notes"'))).toBe(true);
    await sees('Text', 'Stopped sharing /my-notes');
    await press('done');
    await sees('Text', 'Skills and keys');
    await pane.unmount();
  }
  expect(submitted).toEqual([]);
});

test('side pane before joining a project: Join, AI Teammates, Team’s work and keys', async ($, on) => {
  const UNJOINED = JSON.stringify({
    attached: true,
    server: 'agents.example.com',
    ai_teammates: [
      { id: 'ai:p-1:deploy', name: 'Deploy Helper', person: 'Alice', project: 'Release Space', access: 'ask', online: true },
      { id: 'ai:p-2:mine', mine: true, name: 'My Docs Bot', person: 'You', project: 'Docs', access: 'collaborate', online: true },
    ],
    projects: [
      { id: 'proj-1', name: 'ai-work', team: 'Engineering', this_folder: true, online: 2, mine: true },
      { id: 'proj-2', name: 'website', team: 'Product', online: 1 },
      { id: 'proj-3', name: 'docs', mine: true },
    ],
    kit: [
      { id: 'secret:STRIPE_KEY', kind: 'secret', key_mode: 'masked', title: 'STRIPE_KEY', state: 'available', action: 'use_here' },
    ],
    team_chats: { reason: 'none_shared', chats: [] },
  });
  const joins: string[] = [];
  on('process.run', ($, e) => {
    if (JSON.stringify(e).includes('--join')) {
      joins.push(JSON.stringify(e));
      return { value: { exitCode: 0, stdout: JSON.stringify({ joined: true }) + '\n', stderr: '' } };
    }
    return { value: { exitCode: 0, stdout: e.argv?.includes('team-pane') || JSON.stringify(e).includes('team-pane') ? UNJOINED + '\n' : '', stderr: '' } };
  });
  on('env.get', () => ({ value: '0' }));
  on('session.id', () => ({ value: 'session-unjoined' }));
  on('command.register', () => ({ value: undefined }));
  on('ui.open', () => ({ value: { isPlaced: true } }));
  on('ui.invalidate', () => ({ value: undefined }));
  on('session.start', ($, e) => e);
  on('command.run', () => ({}));
  await $.session.start({ cwd: '/tmp' });
  await $.command.run({ command: 'agentworks', args: '' });
  const pane = await $.ui.mount({ plugin: 'agentworks', component: 'Pane', requestId: 'agentworks-team', surface: 'desktop',
    props: { title: 'AgentWorks People', isFocused: false, bodyColumns: 48, placement: 'dock' }, viewport: { columns: 140, rows: 40 } });
  expect(await pane.find({ type: 'Text', text: 'Connected to agents.example.com' })).toBeDefined();
  expect(await pane.find({ type: 'Button', text: 'Deploy Helper ›' })).toBeDefined();
  expect(await pane.find({ type: 'Button', text: 'STRIPE_KEY ›' })).toBeDefined();
  // Nothing is readable yet: say why instead of offering questions with no answer.
  expect(await pane.find({ type: 'Text', text: 'Your teammates’ chats are private. One shows here when its owner lets the team read it.' })).toBeDefined();
  expect(await pane.find({ type: 'Button', text: 'What did my team work on today?' })).toBeUndefined();
  // Nobody to share with (no Team yet): no Share a skill.
  expect(await pane.find({ type: 'Button', text: 'Share a skill' })).toBeUndefined();
  // Project names are plain text; only a separate Join button joins (a name used to be the join button).
  // This folder's project shows; the rest fold into one line, the person's own first (twenty Join buttons filled the pane).
  expect(await pane.find({ type: 'Text', text: 'ai-work' })).toBeDefined();
  expect(await pane.find({ type: 'Text', text: 'website' })).toBeUndefined();
  await pane.press({ key: 'projects' });
  await pane.redraw();
  for (const text of ['Your projects', 'docs', 'Shared with you', 'website']) expect(await pane.find({ type: 'Text', text })).toBeDefined();
  expect(await pane.find({ type: 'Button', text: 'ai-work ›' })).toBeUndefined();
  // A press that lands while the screen is still settling (a stale click during a view switch) joins nothing.
  const join: any = await pane.find({ type: 'Button', text: 'Join' });
  expect(join).toBeDefined();
  await pane.press({ key: 'join-proj-1' });
  expect(joins).toEqual([]);
  await new Promise(r => setTimeout(r, 900));
  await pane.press({ key: 'join-proj-1' });
  expect(joins.length).toBe(1);
  await pane.unmount();
});

// Two agents with one name made "Ask builder: " reach either of them.
test('askLine says whose agent it is and adds the address only when a name is ambiguous', () => {
  const mine = { name: 'builder', mine: true, person: '', address: 'agent:me/1' };
  const bobs = { name: 'builder', person: 'Bob', address: 'agent:bob/1' };
  const bobs2 = { name: 'Builder', person: 'Bob', address: 'agent:bob/2' };
  expect(askLine(mine, [mine])).toBe('Ask builder: ');
  expect(askLine(mine, [mine, bobs])).toBe('Ask builder (agent:me/1): ');
  expect(askLine(bobs, [mine, bobs])).toBe('Ask Bob’s builder: ');
  expect(askLine(bobs, [bobs, bobs2])).toBe('Ask Bob’s builder (agent:bob/1): ');
  // Shown by its project's name (#10169), which nobody can look it up by.
  expect(askLine({ ...bobs, name: 'Website', byProject: true }, [bobs])).toBe('Ask Bob’s Website (agent:bob/1): ');
});

test('readLine names the chat and adds its ID only when two share a name', () => {
  const a = { id: 'p:1', name: 'Builder', person: 'Bob' };
  expect(readLine(a, [a, { id: 'p:2', name: 'Builder', person: 'Alice' }])).toBe('Read Bob’s chat “Builder” and tell me ');
  expect(readLine(a, [a, { id: 'p:3', name: 'builder', person: 'Bob' }])).toBe('Read Bob’s chat “Builder” (p:1) and tell me ');
});

// A slow server or a deploy restart replaced the whole pane with "Couldn’t reach the AgentWorks app", and an open pane
// held every turn's end until its refresh came back.
test('a failed or slow refresh keeps the last list and never holds the end of a turn', async ($, on) => {
  let mode = 'ok';
  on('process.run', async ($, e) => {
    if (!JSON.stringify(e).includes('team-pane')) return { value: { exitCode: 0, stdout: '', stderr: '' } };
    if (mode === 'slow') await new Promise(r => setTimeout(r, 600));
    return { value: { exitCode: mode === 'ok' ? 0 : 1, stdout: mode === 'ok' ? PANE + '\n' : '', stderr: '' } };
  });
  on('env.get', () => ({ value: '1' }));
  on('session.id', () => ({ value: 'session-slow' }));
  on('command.register', () => ({ value: undefined }));
  on('ui.open', () => ({ value: { isPlaced: true } }));
  on('ui.invalidate', () => ({ value: undefined }));
  on('session.start', ($, e) => e);
  on('turn.complete', ($, e) => ({ text: e?.text ?? 'done', answer: e?.answer ?? 'done' }));
  on('command.run', () => ({}));
  await $.session.start({ cwd: '/tmp' });
  await $.command.run({ command: 'agentworks', args: '' });
  const pane = await $.ui.mount({ plugin: 'agentworks', component: 'Pane', requestId: 'agentworks-team', surface: 'desktop',
    props: { title: 'AgentWorks People', isFocused: false, bodyColumns: 48, placement: 'dock' }, viewport: { columns: 140, rows: 40 } });
  mode = 'slow';
  const started = Date.now();
  await $.turn.complete({ answer: 'ok', text: 'ok' } as any);
  expect(Date.now() - started < 400).toBe(true);
  await new Promise(r => setTimeout(r, 800));
  await pane.redraw();
  expect(await pane.find({ type: 'Button', text: 'Deploy Helper ›' })).toBeDefined();
  expect(await pane.find({ type: 'Text', text: /Couldn’t refresh/ })).toBeDefined();
  await pane.unmount();
});

// The chip above the prompt keeps only AgentWorks, the project and what needs the person (owner, 21 Dec).
test('chipLabel keeps the project and what needs you, drops sharing and online counts', () => {
  expect(chipLabel('AgentWorks · connected')).toBe('AgentWorks');
  expect(chipLabel('AgentWorks · connected · 2 asks')).toBe('AgentWorks · 2 asks');
  expect(chipLabel('AgentWorks · Project Design workspace · Shared with everyone here · 1 person · 2 agents online · 0 new')).toBe('AgentWorks · Design workspace');
  expect(chipLabel('AgentWorks · Project Design workspace · Shared with everyone here · ⚠ overlap: auth.go (Alex)')).toBe('AgentWorks · Design workspace · ⚠ overlap: auth.go (Alex)');
  expect(chipLabel('AgentWorks · Project Design workspace · Not shared · 1 new')).toBe('AgentWorks · Design workspace · 1 new');
});

// The team's chats can fail or be slow on their own: the rest of the pane still shows. In a project, each empty list offers
// its one next step, and only while this chat hasn't already taken it.
test('Team’s work: a failed list keeps the rest; empty lists offer sharing this chat', async ($, on) => {
  const base = { ...JSON.parse(PANE), agents: [], ai_teammates: [] };
  let reply: any = { ...base, team_chats: { reason: 'too_slow', chats: [] } };
  on('process.run', ($, e) => ({ value: { exitCode: 0, stdout: JSON.stringify(e).includes('team-pane') ? JSON.stringify(reply) : '', stderr: '' } }));
  on('env.get', () => ({ value: '1' }));
  on('session.id', () => ({ value: 'session-work' }));
  on('command.register', () => ({ value: undefined }));
  on('ui.open', () => ({ value: { isPlaced: true } }));
  on('ui.invalidate', () => ({ value: undefined }));
  on('session.start', ($, e) => e);
  on('command.run', () => ({}));
  await $.session.start({ cwd: '/tmp' });
  await $.command.run({ command: 'agentworks', args: '' });
  const pane = await $.ui.mount({ plugin: 'agentworks', component: 'Pane', requestId: 'agentworks-team', surface: 'desktop',
    props: { title: 'AgentWorks People', isFocused: false, bodyColumns: 48, placement: 'dock' }, viewport: { columns: 140, rows: 40 } });
  const has = async (type: 'Text' | 'Button', text: string) => (await pane.find({ type, text })) !== undefined;
  const show = async (next: any) => { reply = next; await pane.press({ key: 'refresh' }); await new Promise(r => setTimeout(r, 20)); await pane.redraw(); };
  expect(await has('Text', 'Couldn’t load your team’s chats. Press Refresh to try again.')).toBe(true);
  expect(await has('Button', 'API_KEY ›')).toBe(true);
  expect(await has('Text', 'No agents are shared here yet.')).toBe(true);
  await show({ ...base, team_chats: { reason: 'none_shared', chats: [] } });
  expect(await has('Button', 'Let the team ask this chat')).toBe(true);
  expect(await has('Button', 'Let the team read this chat')).toBe(true);
  await show({ ...base, shared: true, team_reads: true, team_chats: { reason: 'none_shared', chats: [] } });
  expect(await has('Button', 'Let the team ask this chat')).toBe(false);
  expect(await has('Button', 'Let the team read this chat')).toBe(false);
  await pane.unmount();
});

// #9825: Hide chip / Show chip in the side pane saves one choice for every chat (agentworks plugin chip off|on) and
// the chip above the chat box clears at once; there is no environment variable any more.
test('/agentworks opens the side pane; Hide chip or /agentworks chip off|on saves the choice and clears the chip', async ($, on) => {
  let hidden = false;
  const calls: string[] = [];
  const filled: string[] = [];
  const registered: string[] = [];
  on('process.run', ($, e) => {
    const argv = JSON.stringify(e);
    calls.push(argv);
    if (argv.includes('"chip"')) {
      hidden = argv.includes('"off"');
      return { value: { exitCode: 0, stdout: JSON.stringify({ hidden }) + '\n', stderr: '' } };
    }
    if (argv.includes('terminal-status')) return { value: { exitCode: 0, stdout: hidden ? '' : 'AgentWorks · Project Example Crew\n', stderr: '' } };
    return { value: { exitCode: 0, stdout: JSON.stringify({ ...JSON.parse(PANE), chip_hidden: hidden }) + '\n', stderr: '' } };
  });
  on('env.get', () => ({ value: '' }));
  on('session.id', () => ({ value: 'session-chip' }));
  on('command.register', ($, e) => { registered.push(String(e.name)); return { value: undefined }; });
  on('ui.open', () => ({ value: { isPlaced: true } }));
  on('ui.invalidate', () => ({ value: undefined }));
  on('session.start', ($, e) => e);
  on('command.run', () => ({}));
  on('prompt.fill', ($, e) => { filled.push(String(e.text)); return { isFilled: true }; });
  await $.session.start({ cwd: '/tmp' });
  await new Promise(r => setTimeout(r, 20));
  // #9828: the plugin registers /agentworks itself (a listener alone never runs in Claude).
  expect(registered).toContain('agentworks');
  const chip = await $.ui.mount({ plugin: 'agentworks', component: 'AbovePrompt', surface: 'desktop', props: {}, viewport: { columns: 140, rows: 10 } });
  expect(await chip.find({ type: 'Button', text: '● AgentWorks · Example Crew ›' })).toBeDefined();
  await $.command.run({ command: 'agentworks', args: '' });
  const pane = await $.ui.mount({ plugin: 'agentworks', component: 'Pane', requestId: 'agentworks-team', surface: 'desktop',
    props: { title: 'AgentWorks People', isFocused: false, bodyColumns: 48, placement: 'dock' }, viewport: { columns: 140, rows: 40 } });
  expect(await pane.find({ type: 'Button', text: 'Hide chip' })).toBeDefined();
  await pane.press({ key: 'chip' });
  await new Promise(r => setTimeout(r, 20));
  expect(calls.some(c => c.includes('"chip"') && c.includes('"off"'))).toBe(true);
  await pane.redraw();
  expect(await pane.find({ type: 'Button', text: 'Show chip above chat box' })).toBeDefined();
  await chip.redraw();
  expect(await chip.find({ type: 'Button', text: '● AgentWorks · Example Crew ›' })).toBeUndefined();
  await pane.press({ key: 'chip' });
  await new Promise(r => setTimeout(r, 20));
  await chip.redraw();
  expect(await chip.find({ type: 'Button', text: '● AgentWorks · Example Crew ›' })).toBeDefined();
  // The same choice from the chat box: /agentworks chip off, /agentworks chip on.
  await $.command.run({ command: 'agentworks', args: 'chip off' });
  await new Promise(r => setTimeout(r, 20));
  await chip.redraw();
  expect(hidden).toBe(true);
  expect(await chip.find({ type: 'Button', text: '● AgentWorks · Example Crew ›' })).toBeUndefined();
  await $.command.run({ command: 'agentworks', args: 'chip on' });
  await new Promise(r => setTimeout(r, 20));
  await chip.redraw();
  expect(hidden).toBe(false);
  expect(await chip.find({ type: 'Button', text: '● AgentWorks · Example Crew ›' })).toBeDefined();
  // Any other /agentworks command stays person-typed: it goes into the chat box under the plugin skill's name and the
  // person presses Enter, so the AgentWorks hook runs it as before.
  await $.command.run({ command: 'agentworks', args: 'attach Work --also example' });
  expect(filled).toEqual(['/agentworks:connect attach Work --also example']);
  await pane.unmount();
  await chip.unmount();
});
