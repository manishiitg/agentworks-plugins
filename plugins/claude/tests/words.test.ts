import { expect, test } from 'claude-code/testing';

import { wordsFor } from '../hooks/words.js';

// #11981: the line above the permission box is asked for with the tool and the action only, never with a key's value.
test('only the tool and the action leave the call', () => {
  const ours = 'mcp__plugin_agentworks_agentworks-live__';
  const call = { name: 'vault', arguments: { action: 'mine_set_secret', name: 'KEY', value: 'made-up-value' } };
  expect(wordsFor(ours + 'call_tool', call)).toEqual(['vault', 'mine_set_secret']);
  expect(wordsFor(ours + 'agentworks', { action: 'team_sync', team_action: 'fork_send', person: 'Sam' })).toEqual(['agentworks', 'team_sync/fork_send']);
  expect(wordsFor(ours + 'ask_agent', { message: 'hi' })).toEqual(['ask_agent', '-']);
  expect(wordsFor(ours + 'call_tool', { name: 'vault.docs2.docs2__read', arguments: { action: 'made-up-value' } })).toEqual(['vault.app', '-']);
  expect(wordsFor(ours + 'call_tool', { name: 'made-up value 123', arguments: {} })).toBe(null);
});
