// Claude Code. Runs headless, sandboxed to its own copy, without the user's settings, plugins or MCP servers.
import path from 'node:path';
import { short, kindOfCommand } from './shared.mjs';
export const bin = 'claude';
// Folders this CLI may leave behind. They are removed before the jury sees the work: they would give away its author.
export const traces = ['.claude'];
export const args = (f) => ['-p', '--model', f.model, ...(f.effort ? ['--effort', f.effort] : []),
  '--output-format', 'stream-json', '--include-partial-messages', '--verbose', '--safe-mode', '--strict-mcp-config', '--no-session-persistence',
  '--tools', 'Bash,Read,Edit,Write', '--permission-mode', 'acceptEdits',
  '--settings', JSON.stringify({ sandbox: { enabled: true, autoAllowBashIfSandboxed: true, allowUnsandboxedCommands: false } })];
export const parse = (m) => {
  if (m.type === 'system' && m.subtype === 'status' && m.status === 'requesting') return [{ kind: 'think', text: 'Thinking' }];
  if (m.type === 'result' && m.is_error) return [{ kind: 'error', text: short(m.result || m.subtype) }];
  if (m.type !== 'assistant') return [];
  return m.message.content.flatMap((b) => {
    if (b.type === 'text' && b.text.trim()) return [{ kind: 'say', text: short(b.text, 260) }];
    if (b.type === 'thinking' && b.thinking) return [{ kind: 'think', text: short(b.thinking) }];
    if (b.type !== 'tool_use') return [];
    if (b.name === 'Bash') return [{ kind: kindOfCommand(b.input.command), text: short(b.input.command) }];
    return [{ kind: b.name === 'Read' ? 'read' : 'edit', text: path.basename(b.input.file_path || '') }];
  });
};
export const answer = (m) => (m.type === 'result' ? m.result || '' : null);
// Partial output: it is generating, even if nothing visible has happened yet
export const alive = (m) => m.type === 'stream_event';
