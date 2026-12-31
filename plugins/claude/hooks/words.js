// One plain line above Claude Code's permission box for a call of ours: "Share one of your keys or apps with a project's
// Team." (#11981). The box itself shows the tool's name and what is passed to it. The question and every rule of the
// person stay as they are. The `agentworks` command has the words. It gets the tool and the action, never what else is in
// the call, which can be a key.
export const OURS = 'mcp__plugin_agentworks_agentworks-live__';

export function wordsFor(tool, input) {
  let name = String(tool).slice(OURS.length);
  let args = input;
  if (name === 'call_tool') { name = input?.name; args = input?.arguments; }
  if (String(name).startsWith('vault.')) return ['vault.app', '-']; // a connected app: what it is asked stays here
  let action = args?.action || '-';
  if (name === 'agentworks' && action === 'team_sync') action += '/' + args.team_action;
  const words = [name, action, args?.scope].filter(Boolean).map(String);
  return words.every((word) => /^[a-z_/-]{1,80}$/.test(word)) ? words : null;
}

export function registerWords(on) {
  on('classic.PermissionRequest', async ($, e, next) => {
    try {
      const words = String(e.tool_name).startsWith(OURS) ? wordsFor(e.tool_name, e.tool_input) : null;
      if (words) {
        const result = await $.process.run(['agentworks', 'plugin', 'words', '--', ...words], { timeoutMs: 1500 });
        const line = result.exitCode === 0 ? result.stdout.trim() : '';
        if (line && !line.includes('\n')) $.ui.log(line); // more than one line is help text, not our sentence
      }
    } catch { /* the box says what is called */ }
    return next(e);
  });
}
