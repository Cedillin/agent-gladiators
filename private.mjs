// The arena's own files: originals, judge scripts, copies under judgement and the control socket.
// Outside the system's temporary folder on purpose: the fighters can write there.
import { mkdirSync, chmodSync } from 'node:fs';
import { homedir } from 'node:os';
import path from 'node:path';
export const HOME_DIR = path.join(homedir(), process.platform === 'darwin' ? 'Library/Caches' : '.cache', 'agent-gladiators');
mkdirSync(HOME_DIR, { recursive: true }); chmodSync(HOME_DIR, 0o700);
