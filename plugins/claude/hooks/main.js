import { registerStatus } from './status.js';
import { registerTeam } from './team.js';
import { registerFork } from './fork.js';
import { register as registerMessages } from './messages.js';

export function register(on) {
  registerStatus(on);
  registerTeam(on);
  registerFork(on);
  registerMessages(on);
}
