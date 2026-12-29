// Codex. Runs headless, sandboxed to its own copy, without the user's config, rules or web search.
import path from 'node:path';
import { short, kindOfCommand } from './shared.mjs';
export const bin = 'codex';
export const traces = ['.codex', '.agents'];
export const args = (f, { images = [] } = {}) => ['exec', ...(images.length ? [`--image=${images.join(',')}`] : []), '-m', f.model, ...(f.effort ? ['--effort', f.effort] : []),
  '--ignore-user-config', '--ignore-rules', '--ephemeral', '--skip-git-repo-check', '--no-subagents', '--web-search', 'disabled',
  '-s', 'workspace-write', '--json', '--reasoning-summary', 'concise', '-'];
// Drops the shell wrapper, and the rtk proxy some people put in front of every command
const unwrap = (c) => c.replace(/^\/bin\/\w+ -l?c ['"]?/, '').replace(/['"]$/, '').replace(/\brtk (proxy )?/g, '');
export const parse = (m) => {
  if (m.type === 'turn.started') return [{ kind: 'think', text: 'Thinking' }];
  if (m.type === 'turn.failed' || m.type === 'error') return [{ kind: 'error', text: short(m.error?.message || m.message) }];
  const i = m.item; if (!i) return [];
  const end = m.type === 'item.completed';
  if (i.type === 'command_execution') return end ? [{ kind: 'think', text: 'Thinking' }] : [{ kind: kindOfCommand(unwrap(i.command)), text: short(unwrap(i.command)) }];
  if (i.type === 'file_change') return end ? [{ kind: 'think', text: 'Thinking' }] : [{ kind: 'edit', text: i.changes.map((c) => path.basename(c.path)).join(', ') }];
  if (end && i.type === 'reasoning' && i.text) return [{ kind: 'think', text: short(i.text.replace(/\*\*/g, '')) }];
  if (end && i.type === 'agent_message') return [{ kind: 'say', text: short(i.text, 260) }];
  return [];
};
export const answer = (m) => (m.type === 'item.completed' && m.item?.type === 'agent_message' ? m.item.text : null);
export const alive = () => false;
