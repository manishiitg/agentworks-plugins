// Opening a chat a teammate gave (#10997). A terminal can't switch chats by itself, so once the copy is on this
// computer the message box gets the /resume line and the person only presses Enter. The agent asks for the copy with
// fork_accept; only after that call does this plugin look for the line, for a few answers, because a chat from another
// app takes longer to get ready than the answer that asked for it.
let waiting = 0;

export async function fillGiven($) {
  if (waiting <= 0) return;
  waiting--;
  try {
    const session = await $.session.id();
    const result = await $.process.run(['agentworks', 'plugin', 'given', 'claude', session], { timeoutMs: 5000 });
    const line = result.exitCode === 0 ? result.stdout.trim() : '';
    if (!/^\/resume [0-9a-f-]{36}$/.test(line)) return;
    waiting = 0;
    await $.prompt.fill({ text: line, mode: 'replace' });
  } catch { /* the agent's answer says the line too when the person asks */ }
}

export function registerGiven(on) {
  on('tool.call', async ($, e, next) => {
    if (e.team_action === 'fork_accept') waiting = 5;
    return next(e);
  });
}
