import { readFile } from 'node:fs/promises';
import { loadAtlas } from '../../packages/world/atlas';
export const diskAtlas = () =>
  loadAtlas(
    async (n) =>
      new Uint8Array(await readFile(new URL('../../public/world/' + n, import.meta.url))).buffer,
  );
