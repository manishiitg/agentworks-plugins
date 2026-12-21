import { expect, test } from 'claude-code/testing';

function processRunArgv(e: any): string[] {
  if (Array.isArray(e?.argv)) return e.argv;
  if (typeof e?.command === 'string') return [e.command, ...(Array.isArray(e.args) ? e.args : [])];
  if (Array.isArray(e?.args)) return e.args;
  return [];
}

function registerBaseMocks(on: any, sessionId: string, envValue = '0') {
  on('env.get', ($, e) => ({ value: e?.name === 'AGENTWORKS_MANAGED_CLAUDE' ? envValue : '0' }));
  on('session.id', () => ({ value: sessionId }));
  on('state.get', () => ({ value: { value: undefined, version: 0 } }));
  on('state.set', () => ({ value: { isSet: true, version: 1 } }));
  on('command.register', () => ({ value: undefined }));
  on('ui.invalidate', () => ({ value: undefined }));
  on('session.start', ($, e) => e);
  on('turn.complete', ($, e) => ({ text: e?.text ?? 'done', answer: e?.answer ?? 'done' }));
  on('session.end', () => ({ sessionId }));
  on('clock.after', () => ({ value: undefined }));
}

// #9795: open, idle Claude Code chats wake via $.prompt.submit and ack only after submit succeeds.
test('watcher streams JSON lines from agentworks plugin watch claude to prompt.submit and ack', async ($, on) => {
  const submitted: string[] = [];
  const acks: string[][] = [];
  let spawnedArgv: string[] = [];
  registerBaseMocks(on, 'idle-desktop-session');
  on('process.run', ($, e) => {
    const argv = processRunArgv(e);
    if (argv.includes('ack')) acks.push(argv);
    return { value: { exitCode: 0, stdout: '', stderr: '' } };
  });
  on('process.spawn', async function* ($, e) {
    spawnedArgv = processRunArgv(e);
    const payload = JSON.stringify({
      attached: true,
      text: 'AgentWorks message from peer-a.',
      message_ids: ['msg-live-1', 'msg-live-2'],
    });
    yield { stream: 'stdout', text: payload.slice(0, 20) };
    yield { stream: 'stdout', text: payload.slice(20) + '\n{"attached":false}\n' };
    return { value: { exitCode: 0 } };
  });
  on('prompt.submit', ($, e) => {
    submitted.push(e.text);
    return { text: e.text };
  });

  await $.session.start({ cwd: '/tmp' });
  await new Promise(resolve => setTimeout(resolve, 60));
  expect(spawnedArgv).toEqual(['agentworks', 'plugin', 'watch', 'claude']);
  expect(submitted).toEqual(['AgentWorks message from peer-a.']);
  expect(acks).toEqual([['agentworks', 'plugin', 'ack', 'claude', 'msg-live-1', 'msg-live-2']]);
  await $.session.end({ reason: 'prompt_input_exit' } as any);
});

test('stopped-session drop skips ack and retries on turn.complete', async ($, on) => {
  let attempts = 0;
  const acks: string[][] = [];
  registerBaseMocks(on, 'stopped-desktop-session');
  on('process.run', ($, e) => {
    const argv = processRunArgv(e);
    if (argv.includes('ack')) acks.push(argv);
    return { value: { exitCode: 0, stdout: '', stderr: '' } };
  });
  let spawns = 0;
  on('process.spawn', async function* () {
    spawns++;
    if (spawns > 1) {
      yield { stream: 'stdout', text: '{"attached":false}\n' };
      return { value: { exitCode: 0 } };
    }
    const payload = JSON.stringify({
      attached: true,
      text: 'AgentWorks message from peer-b.',
      message_ids: ['msg-retry'],
    });
    yield { stream: 'stdout', text: payload + '\n{"attached":false}\n' };
    return { value: { exitCode: 0 } };
  });
  on('prompt.submit', ($, e) => {
    attempts++;
    if (attempts === 1) {
      return { drop: 'the session was stopped and nobody has sent input since' };
    }
    return { text: e.text };
  });

  await $.session.start({ cwd: '/tmp' });
  await new Promise(resolve => setTimeout(resolve, 60));
  expect(attempts).toBe(1);
  expect(acks).toEqual([]);

  await $.turn.complete({ answer: 'ok', text: 'ok' } as any);
  await new Promise(resolve => setTimeout(resolve, 60));
  expect(attempts).toBe(2);
  expect(acks).toEqual([['agentworks', 'plugin', 'ack', 'claude', 'msg-retry']]);
  await $.session.end({ reason: 'prompt_input_exit' } as any);
});

test('managed Claude sessions skip starting the wake watcher', async ($, on) => {
  let spawned = 0;
  registerBaseMocks(on, 'managed-session-1', '1');
  on('process.run', () => ({ value: { exitCode: 0, stdout: '', stderr: '' } }));
  on('process.spawn', async function* () {
    spawned++;
    return { value: { exitCode: 0 } };
  });

  await $.session.start({ cwd: '/tmp' });
  await new Promise(resolve => setTimeout(resolve, 60));
  expect(spawned).toBe(0);
  await $.session.end({ reason: 'prompt_input_exit' } as any);
});
