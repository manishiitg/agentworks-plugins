// A look-up in AgentWorks runs without a permission box: it changes nothing, starts nothing, sends nothing and shows no
// secret (#11981). The same answer as onlyLooks in the `agentworks` command, for people whose command is older than that;
// TestThePluginAndTheCommandAgreeOnLookUps compares the two. Anything this doesn't know gets the box.
import { ACTIONS } from './looks-list.js';
import { OURS } from './words.js';

const TOOLS = {
  catch_up: true, search_work: true, read_chat: true, workspace_map: true, read_artifact: true,
  workflow: ['list', 'get', 'outline'], rooms: ['read'],
};
const CHAT = ['status', 'peers', 'agent_status', 'read', 'continue'];
const TEAM = ['forks', 'people', 'activity', 'asks', 'work_brief'];

export function onlyLooks(tool, input) {
  let args = fields(input);
  if (tool === 'search_tools' || tool === 'get_api_spec') return true;
  if (tool === 'agentworks') return CHAT.includes(args.action) || args.action === 'team_sync' && TEAM.includes(args.team_action);
  if (tool === 'call_tool') { tool = args.name; args = fields(args.arguments); }
  if (typeof tool !== 'string') return false;
  if (Object.hasOwn(TOOLS, tool)) return TOOLS[tool] === true || TOOLS[tool].includes(args.action);
  const scoped = Object.hasOwn(args, 'scope');
  const found = ACTIONS.filter(([family, name, scope]) => family === tool && name === args.action && (!scoped || !scope || scope === args.scope));
  return found.length > 0 && found.every(([, , , look]) => look === true
    || look && Object.keys(args).every((field) => field === 'action' || look.includes(field)));
}

const fields = (value) => value && typeof value === 'object' && !Array.isArray(value) ? value : {};

export function registerLooks(on) {
  on('classic.PreToolUse', async ($, e, next) => {
    // The person's own hooks answer first. Their deny and ask rules win over an allow from here.
    const answer = await next(e);
    if ([answer?.allow, answer?.ask, answer?.deny].some((word) => word !== undefined) || !String(e.tool).startsWith(OURS)) return answer;
    const { tool, tool_use_id, ...args } = e;
    return onlyLooks(tool.slice(OURS.length), answer?.updatedInput ?? args) ? { ...answer, allow: true } : answer;
  });
}
