import { onChipChange, openTeam, refreshTeam, registerAgentworksCommand } from './team.js';
import { checkFork } from './fork.js';
import { openGiven } from './given.js';
import { ensureWakeWatcher, retryPendingWakes, stopWakeWatcher, turnEnded, turnStarted } from './wake.js';

// Optional metadata only. Never read or render the native conversation here.
// Anthropic mods: session/turn lifecycle + AbovePrompt, no interval or render I/O.
let cached = { session: '', line: '' };
let revision = 0;

// The CLI answers exit 0 with one line when attached, exit 0 and nothing when this chat is not attached or the person
// hid the chip from the side pane (clear the chip), and a non-zero exit when the bridge or server could not answer in time (keep the last chip: a slow server
// or a deploy restart must not make "connected" vanish until the next turn).
async function readStatus($) {
  const request = ++revision;
  try {
    const session = await $.session.id();
    if (cached.session && cached.session !== session) cached = { session: '', line: '' };
    const result = await $.process.run(['agentworks', 'plugin', 'terminal-status', 'claude'], { timeoutMs: 6000 });
    if (request !== revision || result.exitCode !== 0) return;
    const line = result.stdout.trim();
    // The CLI emits one sanitized metadata line; never display diagnostics.
    cached = line.startsWith('AgentWorks · ') && !/[\r\n\x00-\x1f\x7f]/.test(line) && line.length < 600 ? { session, line } : { session: '', line: '' };
  } catch { return; /* timed out or could not run: keep the last chip; normal work continues */ } finally {
    if (request === revision) $.ui.invalidate('ui.render');
  }
}

// One handler per lifecycle event for the whole mod; the Team pane (#3357) refreshes with the status line.
async function onSessionStart($, e, next) {
  await registerAgentworksCommand($);
  onChipChange(() => readStatus($)); // Hide chip / Show chip in the side pane redraws the chip at once
  await checkFork($);
  if (e.agentId === undefined) {
    readStatus($); // never holds up the chat: the chip draws when the answer comes
    await ensureWakeWatcher($);
  }
  return next(e);
}

async function onTurnStart($, e, next) {
  if (e.agentId === undefined) {
    turnStarted();
    readStatus($);
    await ensureWakeWatcher($);
  }
  return next(e);
}

async function onTurnComplete($, e, next) {
  if (e.agentId === undefined) {
    readStatus($);
    void refreshTeam($); // turn.complete must return before the next queued turn can start
    retryPendingWakes($);
    void turnEnded($).catch(() => {}); // not awaited, for the same reason
    void openGiven($);
    await ensureWakeWatcher($);
  }
  return next(e);
}

async function onSessionEnd($, e, next) {
  ++revision;
  cached = { session: '', line: '' };
  stopWakeWatcher();
  return next(e);
}

async function renderStatus($, e, next) {
  if (!cached.line || cached.session !== await $.session.id()) return next(e);
  const { Box, Button } = $.ui.resolve(e);
  // One small chip above the prompt (owner, 21 Dec: the full status line was too much): it says this chat is on
  // AgentWorks, which project it is in, and only what needs the person; pressing it opens the side pane.
  return Box({ flexDirection: 'row', children: [
    Button({ key: 'agentworks-team', label: '● ' + chipLabel(cached.line) + ' ›', plain: true, onPress: () => openTeam($) }),
  ] });
}

// The CLI line is shared with terminals ("AgentWorks · Project X · Shared with everyone here · 1 person · 2 agents
// online · 2 asks · 1 new"). The chip keeps "AgentWorks", the project, and what needs the person (asks, goals,
// new messages, overlaps); sharing state and who is online live in the side pane.
export function chipLabel(line) {
  const quiet = p => p === 'connected' || p === 'Shared with everyone here' || p === 'Shared with team' || p === 'Not shared' || p === '0 new' || /^\d+ (person|people)$/.test(p) || / online$/.test(p);
  const parts = line.split(' · ').slice(1).filter(p => !quiet(p));
  if (parts[0] && parts[0].startsWith('Project ')) parts[0] = parts[0].slice(8);
  return ['AgentWorks', ...parts].join(' · ');
}

export function registerStatus(on) {
  on('session.start', onSessionStart);
  on('turn.start', onTurnStart);
  on('turn.complete', onTurnComplete);
  on('session.end', onSessionEnd);
  on('ui.render', { component: 'AbovePrompt' }, renderStatus);
}
