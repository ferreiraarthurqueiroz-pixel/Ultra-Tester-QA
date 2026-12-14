import { spawn } from 'node:child_process';
import { mkdtemp, readFile, rm, stat, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Ajv } from 'ajv';
import { stopTree } from './execute.js';
import { isProvider, providerName, type Provider } from './provider.js';

export class ProviderError extends Error {}

const validator = new Ajv();
const outputLimit = 4 * 1024 * 1024;

export function parseClaude(output: string): unknown {
  const events = output.trim().split('\n').map(line => JSON.parse(line));
  const last = events.at(-1);
  if (last?.type !== 'result' || last.subtype !== 'success' || last.is_error !== false ||
      events.some(event => event.message?.content?.some?.((part: { type: string }) => part.type === 'tool_use'))) {
    throw new ProviderError('Claude Code did not complete a tool-free response');
  }
  const answer = last.result.trim();
  const fenced = /^```(?:json)?\s*([\s\S]*?)\s*```$/i.exec(answer);
  return JSON.parse(fenced?.[1] ?? answer);
}

async function claudeInput(text: string, images: string[]) {
  const content: object[] = [{ type: 'text', text }];
  let total = 0;
  for (const file of images) {
    const { size } = await stat(file);
    total += size;
    if (size > 5_000_000 || total > 18_000_000) throw new ProviderError('Claude Code screenshot budget exceeded');
    content.push({ type: 'image', source: { type: 'base64', media_type: 'image/png', data: await readFile(file, 'base64') } });
  }
  return JSON.stringify({ type: 'user', message: { role: 'user', content } }) + '\n';
}

export async function requestJson(provider: Provider, prompt: string, format: object, timeout: number, images: string[] = []) {
  if (!isProvider(provider)) throw new ProviderError('Unsupported provider');
  const name = providerName(provider);
  const cwd = await mkdtemp(join(tmpdir(), 'ultra-agent-'));
  try {
    let input = prompt;
    let args: string[];
    if (provider === 'claude') {
      const model = process.env.ULTRA_QA_CLAUDE_MODEL;
      if (model && !/^[\w][\w./:+-]{0,199}$/.test(model)) throw new ProviderError('Invalid Claude Code model identifier');
      args = ['-p', '--input-format', 'stream-json', '--output-format', 'stream-json', '--verbose',
        '--tools', '', '--disable-slash-commands', '--no-session-persistence', '--max-turns', '1',
        '--setting-sources', 'user', '--settings', '{"disableAllHooks":true}',
        '--strict-mcp-config', '--mcp-config', '{"mcpServers":{}}', ...(model ? ['--model', model] : [])];
      input = await claudeInput(prompt + '\nReturn just one JSON object matching this JSON Schema:\n' + JSON.stringify(format), images);
    } else {
      await writeFile(join(cwd, 'schema.json'), JSON.stringify(format));
      args = ['exec', '--ignore-user-config', '--ephemeral', '--skip-git-repo-check',
        ...images.flatMap(file => ['--image', file]),
        '--sandbox', 'read-only', '--output-schema', 'schema.json', '--output-last-message', 'plan.json', '-'];
    }
    const child = spawn(provider, args, {
      cwd, stdio: ['pipe', 'pipe', 'ignore'], windowsHide: true, detached: process.platform !== 'win32',
    });
    let blocker: string | undefined;
    const abort = (reason: string) => {
      if (blocker) return;
      blocker = name + ' ' + reason;
      stopTree(child);
    };
    const chunks: Buffer[] = [];
    let bytes = 0;
    child.stdout.on('data', (chunk: Buffer) => {
      if (provider !== 'claude') return;
      bytes += chunk.length;
      if (bytes > outputLimit) abort('output limit exceeded');
      else chunks.push(chunk);
    });
    const timer = setTimeout(() => abort('session timeout'), timeout);
    const code = await new Promise<number | null>((resolve, reject) => {
      child.once('error', () => reject(new ProviderError(name + ' could not start. Check PATH and permissions.')));
      child.once('close', resolve);
      child.stdin.once('error', () => abort('prompt delivery failed'));
      child.stdin.end(input);
    }).finally(() => clearTimeout(timer));
    if (code !== 0 || blocker) throw new ProviderError(blocker ?? name + ' exited with code ' + code + '. Check authentication and model access.');
    const result: unknown = provider === 'claude' ? parseClaude(Buffer.concat(chunks).toString('utf8'))
      : JSON.parse(await readFile(join(cwd, 'plan.json'), 'utf8'));
    if (!validator.validate(format, result)) throw new ProviderError(name + ' response failed schema validation');
    return result as Record<string, unknown>;
  } catch (error) {
    if (error instanceof ProviderError) throw error;
    throw new ProviderError(name + ' invalid response or session error');
  } finally {
    await rm(cwd, { recursive: true, force: true });
  }
}

export async function probeProvider(provider: Provider) {
  try {
    await requestJson(provider, 'Return exactly {"ready":true}. Do not use tools.', {
      type: 'object', additionalProperties: false, required: ['ready'], properties: { ready: { type: 'boolean', enum: [true] } },
    }, 60000);
    return { provider, ready: true };
  } catch (error) {
    return { provider, ready: false, blocker: error instanceof ProviderError ? error.message : 'Probe failed' };
  }
}
