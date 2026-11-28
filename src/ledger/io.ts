// File I/O behind an interface so tests can simulate torn writes, crashes and slow fsync.
import { mkdir, open, readdir, readFile, rm, stat, truncate as fsTruncate } from 'node:fs/promises';

export interface LedgerIO {
  mkdirp(dir: string): Promise<void>;
  list(dir: string): Promise<string[]>;
  readText(file: string): Promise<string | null>;
  /** Appends and fsyncs; resolves only after the data is durable. */
  appendDurable(file: string, data: string): Promise<void>;
  /** Truncates to `size` bytes and fsyncs. */
  truncate(file: string, size: number): Promise<void>;
  size(file: string): Promise<number>;
  /** Deletes a file if it exists. */
  remove(file: string): Promise<void>;
}

export const nodeLedgerIO: LedgerIO = {
  async mkdirp(dir) {
    await mkdir(dir, { recursive: true });
  },
  async list(dir) {
    return readdir(dir);
  },
  async readText(file) {
    try {
      return await readFile(file, 'utf8');
    } catch (e) {
      if ((e as NodeJS.ErrnoException).code === 'ENOENT') return null;
      throw e;
    }
  },
  async appendDurable(file, data) {
    const fh = await open(file, 'a');
    try {
      await fh.write(data);
      await fh.sync();
    } finally {
      await fh.close();
    }
  },
  async truncate(file, size) {
    await fsTruncate(file, size);
    const fh = await open(file, 'r+');
    try {
      await fh.sync();
    } finally {
      await fh.close();
    }
  },
  async remove(file) {
    await rm(file, { force: true });
  },
  async size(file) {
    try {
      return (await stat(file)).size;
    } catch (e) {
      if ((e as NodeJS.ErrnoException).code === 'ENOENT') return 0;
      throw e;
    }
  },
};
