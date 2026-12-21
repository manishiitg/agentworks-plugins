import { expect, test } from 'claude-code/testing';
import { chipLabel } from '../hooks/status.js';
import { askLine, connectApp, fillKit } from '../hooks/team.js';

const at = new Date(Date.now() - 12 * 60000).toISOString();
const PANE = JSON.stringify({
  attached: true, crew_name: 'Example Crew', team_on: true, in_team: true,
  kit: [
    { id: 'org_app:Slack', kind: 'connect_app', title: 'Slack', state: 'available', action: 'use_here' },
    { id: 'k-done', title: 'Apply the Team theme', purpose: 'Same colours as everyone.', state: 'done', steps: ['Read the theme'], done: 1 },
    { id: 'k-1', title: 'Link GitHub issues', purpose: 'Read and update Team issues.', state: 'key', steps: ['Check the tool'], done: 0, keys: ['GITHUB_TOKEN'] },
    { id: 'secret:API_KEY', kind: 'secret', key_mode: 'open', title: 'API_KEY', state: 'available', action: 'use_here' },
    { id: 'step-1', kind: 'step', title: 'Run the app locally', state: 'none' },
  ],
  people: [{ name: 'Owner', online: true }, { name: 'Bob', online: true }],
  agents: [
    { id: 'a-own', mine: true, name: 'my-helper', kind: 'agent', online: false, offline_line: 'Offline for 12 minutes' },
    { id: 'a-own2', mine: true, name: '[AGENTWORKS CONVERSATION CONTINUITY] Continue', kind: 'agent', online: true },
    { id: 'a-1', name: 'reviewer', person: 'Owner', kind: 'agent', online: true, activity: 'running' },
    { id: 'b-0', name: 'claude-ai-work-1a2b3c4d', person: 'Bob', kind: 'agent', online: true },
    { id: 'b-1', name: 'builder', person: 'Bob', kind: 'agent', online: true, cli: 'claude', workers: ['tester'] },
    { id: 'b-2', name: 'tester', person: 'Bob', kind: 'agent', online: false, cli: 'Codex', parent: 'builder', worker: true },
  ],
  watchers: [{ id: 'w-1', name: 'Bug reports', where: '#bugs', project: 'Example Crew', on: true }],
  ai_teammates: [
    { id: 'ai:p-priv:deploy', name: 'Deploy Helper', person: 'Alice', project: 'Release Space', access: 'collaborate', online: true, purpose: 'Ships staging builds', address: 'agent:alice/chat-1234', examples: ['What failed in staging?'], icon: '🚀' },
  ],
});

// #3357: the Team pane only shows what the app returns. Owner, 22 Dec: no Needs you, asks or Working now; keys and
// Watchers are separate; pressing an agent fills "Ask <name>: " in the chat box instead of opening its chat.
test('Team pane: AI Teammates, Keys, Watchers, People folded per person, Recommended to-dos; a name fills an ask', async ($, on) => {
  const runs: string[] = [];
  const filled: string[] = [];
  on('process.run', ($, e) => { runs.push(JSON.stringify(e)); return { value: { exitCode: 0, stdout: e.argv?.includes('team-pane') || JSON.stringify(e).includes('team-pane') ? PANE + '\n' : '', stderr: '' } }; });
  on('env.get', () => ({ value: '0' }));
  on('session.id', () => ({ value: 'session-1' }));
  on('command.register', () => ({ value: undefined }));
  on('ui.open', () => ({ value: { isPlaced: true } }));
  on('ui.invalidate', () => ({ value: undefined }));
  on('session.start', ($, e) => e);
  on('command.run', () => ({}));
  on('prompt.fill', ($, e) => { filled.push(String(e.text)); return { isFilled: true }; });
  await $.session.start({ cwd: '/tmp' });
  await $.command.run({ command: 'agentworks', args: '' });
  for (const surface of ['terminal', 'desktop'] as const) {
    const pane = await $.ui.mount({ plugin: 'agentworks', component: 'Pane', requestId: 'agentworks-team', surface,
      props: { title: 'AgentWorks People', isFocused: false, bodyColumns: 48, placement: 'dock' }, viewport: { columns: 140, rows: 40 } });
    expect(await pane.find({ type: 'Text', text: 'AI Teammates (1)' })).toBeDefined();
    expect(await pane.find({ type: 'Button', text: 'Deploy Helper ›' })).toBeDefined();
    expect(await pane.find({ type: 'Text', text: 'Alice · Collaborate' })).toBeDefined();
    expect(await pane.find({ type: 'Text', text: '🚀' })).toBeDefined();
    expect(await pane.find({ type: 'Text', text: 'Keys (1)' })).toBeDefined();
    expect(await pane.find({ type: 'Button', text: 'API_KEY ›' })).toBeDefined();
    expect(await pane.find({ type: 'Text', text: 'Watchers (1)' })).toBeDefined();
    expect(await pane.find({ type: 'Text', text: 'Bug reports' })).toBeDefined();
    expect(await pane.find({ type: 'Button', text: '+ Watch a Slack channel' })).toBeDefined();
    for (const gone of ['Needs you', 'Asks for this agent (1)', 'Working now', 'Keys & Watchers']) expect(await pane.find({ type: 'Text', text: gone })).toBeUndefined();
    // Recommended lists only to-dos; Slack (ready) and done items are not listed, Team setup steps fold into one line.
    expect(await pane.find({ type: 'Text', text: 'Recommended (1 to do)' })).toBeDefined();
    expect(await pane.find({ type: 'Button', text: 'Link GitHub issues ›' })).toBeDefined();
    expect(await pane.find({ type: 'Button', text: 'Slack ›' })).toBeUndefined();
    expect(await pane.find({ type: 'Button', text: 'Apply the Team theme ›' })).toBeUndefined();
    expect(await pane.find({ type: 'Button', text: '▸ 1 Team setup step' })).toBeDefined();
    // Each teammate is one line that opens into their agents; your own agents are one line too.
    expect(await pane.find({ type: 'Text', text: 'Bob' })).toBeDefined();
    expect(await pane.find({ type: 'Button', text: '▸ 3 agents' })).toBeDefined();
    expect(await pane.find({ type: 'Button', text: '▸ 2' })).toBeDefined();
    expect(await pane.find({ type: 'Button', text: 'builder ›' })).toBeUndefined();
    await pane.press({ key: 'who-p:Bob' });
    await pane.redraw();
    expect(await pane.find({ type: 'Button', text: 'builder ›' })).toBeDefined();
    // CLI names are matched whatever their case; a worker folds under its parent.
    expect(await pane.find({ type: 'Text', text: '✳ Claude · 1 worker' })).toBeDefined();
    expect(await pane.find({ type: 'Button', text: 'tester ›' })).toBeUndefined();
    await pane.press({ key: 'tree-p:Bob|b-1' });
    await pane.redraw();
    expect(await pane.find({ type: 'Button', text: 'tester ›' })).toBeDefined();
    // Pressing a name puts an ask in the chat box; no chat view opens and nothing else is read.
    const before = runs.length;
    await pane.press({ key: 'ask-p:Bob|b-1' });
    expect(filled.at(-1)).toBe('Ask Bob’s builder: ');
    expect(runs.length).toBe(before);
    await pane.press({ key: 'ai-ask-0' });
    expect(filled.at(-1)).toBe('Ask Alice’s Deploy Helper: ');
    await pane.redraw();
    expect(await pane.find({ type: 'Button', text: 'Refresh' })).toBeDefined();
    expect(await pane.find({ type: 'Button', text: '‹ People' })).toBeUndefined();
    await pane.press({ key: 'tree-p:Bob|b-1' });
    await pane.press({ key: 'who-p:Bob' });
    await pane.unmount();
  }
});

test('Unjoined Team pane shows org Teams, AI Teammates, keys, and 1-click project connect', async ($, on) => {
  const UNJOINED = JSON.stringify({
    attached: true,
    server: 'agents.example.com',
    org_teams: ['Engineering', 'Product'],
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
      { id: 'org_app:Zendesk', kind: 'connect_app', title: 'Zendesk', state: 'available', action: 'use_here' },
      { id: 'secret:STRIPE_KEY', kind: 'secret', key_mode: 'masked', title: 'STRIPE_KEY', state: 'available', action: 'use_here' },
      { id: 'brain:acme/handbook', kind: 'brain', title: 'acme/handbook', state: 'available', local_copy: true, action: 'use_here' },
    ],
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
  expect(await pane.find({ type: 'Text', text: 'Teams: Engineering, Product' })).toBeDefined();
  expect(await pane.find({ type: 'Text', text: 'AI Teammates (2)' })).toBeDefined();
  expect(await pane.find({ type: 'Button', text: 'Deploy Helper ›' })).toBeDefined();
  expect(await pane.find({ type: 'Text', text: 'Yours · Collaborate' })).toBeDefined();
  // Keys have their own section; ready apps and Brain are not to-dos, and without Slack there is no Watchers section.
  expect(await pane.find({ type: 'Button', text: 'STRIPE_KEY ›' })).toBeDefined();
  expect(await pane.find({ type: 'Button', text: 'Zendesk ›' })).toBeUndefined();
  expect(await pane.find({ type: 'Text', text: 'Watchers' })).toBeUndefined();
  expect(await pane.find({ type: 'Button', text: '+ Watch a Slack channel' })).toBeUndefined();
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
  expect(await pane.find({ type: 'Text', text: 'AI Teammates (1)' })).toBeDefined();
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

test('fillKit submits Recommended action via $.prompt.submit and falls back to $.prompt.fill on drop', async ($, on) => {
  const submitted: string[] = [];
  const filled: string[] = [];
  let dropNext = '';
  on('ui.invalidate', () => ({ value: undefined }));
  on('prompt.submit', (_$, e: any) => {
    submitted.push(e.text);
    return dropNext ? { drop: dropNext } : { text: e.text };
  });
  on('prompt.fill', (_$, e: any) => {
    filled.push(e.text);
    return { isFilled: true };
  });

  // fillKit is called with the hooks' $; the test $ has no ui.invalidate, so hand it only what fillKit uses.
  const kit$: any = { prompt: { submit: (a: any) => $.prompt.submit(a), fill: (a: any) => $.prompt.fill(a) }, ui: { invalidate() {} } };
  await fillKit(kit$, { title: 'Zendesk', prompt: 'Use Zendesk from AgentWorks.' });
  expect(submitted).toEqual(['Use Zendesk from AgentWorks.']);
  expect(filled).toEqual([]);

  dropNext = 'busy';
  await fillKit(kit$, { title: 'Deploy skill', prompt: 'Install deploy skill.' });
  expect(submitted).toEqual(['Use Zendesk from AgentWorks.', 'Install deploy skill.']);
  expect(filled).toEqual(['Install deploy skill.']);
});

test('connectApp invokes agentworks plugin team-pane claude --connect for browser OAuth', async () => {
  const calls: string[][] = [];
  // connectApp only runs the CLI and redraws: a plain stand-in for $ keeps this to its own logic.
  const app$: any = {
    process: { run: async (argv: string[]) => {
      calls.push(argv);
      return { exitCode: 0, stdout: JSON.stringify({ opened: true, connected: false, name: 'Slack', auth_url: 'https://slack.example.com/oauth' }) + '\n', stderr: '' };
    } },
    ui: { invalidate() {} },
  };
  const res: any = await connectApp(app$, { title: 'Slack', kind: 'connect_app', state: 'none' }, 'proj-1');
  expect(res.opened).toBe(true);
  expect(calls[0]).toEqual(['agentworks', 'plugin', 'team-pane', 'claude', '--connect', 'Slack', '--crew-id', 'proj-1']);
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
