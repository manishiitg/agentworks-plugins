import { noteRead } from './wake.js';

// Opening a chat a teammate gave (#10997). The agent asks for the copy with fork_accept. When its answer is done and the
// copy is on this computer, Claude Code opens it by itself. A later turn may be about something else, and an older Claude
// Code can't switch: then the message box gets the /resume line and the person presses Enter. Only after fork_accept does
// this plugin look for the line, for a few answers, because a large chat can take longer to get ready than the answer.
const answers = 5;
let waiting = 0;

export async function openGiven($) {
  if (waiting <= 0) return;
  const askedNow = waiting === answers;
  waiting--;
  try {
    const session = await $.session.id();
    const result = await $.process.run(['agentworks', 'plugin', 'given', 'claude', session], { timeoutMs: 5000 });
    const line = result.exitCode === 0 ? result.stdout.trim() : '';
    if (!/^\/resume [0-9a-f-]{36}$/.test(line)) return;
    waiting = 0;
    if (askedNow && await switched($, line.slice('/resume '.length))) return;
    await $.prompt.fill({ text: line, mode: 'replace' });
  } catch { /* the agent's answer says the line too when the person asks */ }
}

async function switched($, id) {
  try { return (await $.session.load({ id })).id === id; } catch { return false; }
}

export function registerGiven(on) {
  on('tool.call', async ($, e, next) => {
    if (e.team_action === 'fork_accept') waiting = answers;
    const answer = await next(e);
    noteRead(e, answer);
    return answer;
  });
}
