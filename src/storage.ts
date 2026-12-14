import { randomUUID } from 'node:crypto';
import { mkdir, rename, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { within } from './project.js';

export async function save(directory: string, name: string, data: string) {
  const path = join(directory, name);
  const temporary = path + '.' + randomUUID();
  await writeFile(temporary, data, { flag: 'wx', mode: 0o600 });
  await rename(temporary, path);
}

export async function createDirectory(root: string, id: string) {
  let directory = root;
  for (const part of ['.ultra-qa', 'runs', id]) {
    try { await mkdir(join(directory, part), { mode: 0o700 }); }
    catch (error) {
      if (part === id || (error as NodeJS.ErrnoException).code !== 'EEXIST') throw error;
    }
    directory = await within(directory, part);
  }
  return directory;
}
