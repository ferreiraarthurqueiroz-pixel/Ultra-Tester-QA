import { createServer } from 'node:http';
import type { IncomingMessage } from 'node:http';
import { readFile } from 'node:fs/promises';
import { dirname, basename } from 'node:path';
import { once } from 'node:events';
import { save } from './storage.js';

export type Sources = Record<string, string>;
const media: Record<string, string> = { html: 'text/html', css: 'text/css', js: 'application/javascript' };

async function readTitle(request: IncomingMessage): Promise<string | undefined> {
  let body = '';
  for await (const chunk of request) {
    body += String(chunk);
    if (Buffer.byteLength(body) > 2048) return;
  }
  try {
    const title: unknown = JSON.parse(body)?.title;
    if (typeof title === 'string' && title.trim() && title.length <= 320) return title.trim();
  } catch { /* Invalid request data. */ }
}

export async function startJourneyServer(files: Sources, page: string, disk: string) {
  const config: unknown = JSON.parse(files['draft-server.json'] ?? 'null');
  if (!config || typeof config !== 'object' || !('initialTitle' in config) || !('persist' in config) ||
      Object.keys(config).length !== 2 || typeof config.initialTitle !== 'string' ||
      config.initialTitle.length > 320 || typeof config.persist !== 'boolean') throw new Error('Invalid draft server configuration');
  let title = config.initialTitle;
  try { title = await readFile(disk, 'utf8'); }
  catch (error) { if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error; }
  const server = createServer(async (request, response) => {
    response.setHeader('cache-control', 'no-store');
    response.setHeader('x-content-type-options', 'nosniff');
    response.setHeader('content-security-policy', "default-src 'none'; script-src 'self'; style-src 'self'; connect-src 'self'; form-action 'none'; frame-ancestors 'none'; base-uri 'none'");
    const method = request.method;
    try {
      if (request.url === '/draft' && ['GET', 'PUT'].includes(method ?? '')) {
        if (method === 'PUT') {
          const next = await readTitle(request);
          if (!next) { response.writeHead(422).end(); return; }
          if (config.persist) await save(dirname(disk), basename(disk), next);
          title = next;
        }
        response.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify({ title }));
        return;
      }
      const name = request.url === '/' ? page : request.url?.slice(1) ?? '';
      const mime = media[name.split('.').at(-1) ?? ''];
      if (method === 'GET' && mime && Object.hasOwn(files, name)) {
        response.writeHead(200, { 'content-type': mime + '; charset=utf-8' }).end(files[name]);
        return;
      }
      response.writeHead(404).end();
    } catch { response.writeHead(500).end(); }
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const address = server.address();
  if (!address || typeof address === 'string') throw new Error('Missing loopback server address');
  return { url: 'http://127.0.0.1:' + address.port + '/',
    close: () => new Promise<void>((resolve, reject) => {
      server.close(error => error ? reject(error) : resolve());
      server.closeAllConnections();
    }) };
}
