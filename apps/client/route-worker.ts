import { columns, completion, rowTiming, widthFor } from '../../packages/game-core/formation';
import { RULES } from '../../packages/game-core/model';
import { loadAtlas } from '../../packages/world/atlas';
import { Navigator, eta } from '../../packages/navigation/route';
import type { Point } from '../../packages/world/types';
const nav = loadAtlas(async (n) => (await fetch('/world/' + n)).arrayBuffer()).then(
  (a) => new Navigator(a),
);
self.onmessage = async ({
  data,
}: {
  data: {
    seq: number;
    start: Point;
    end: Point;
    blocked: number[];
    count: number;
    garrison: boolean;
    objective: boolean;
  };
}) => {
  try {
    const n = await nav,
      blocked = new Set(data.blocked),
      path = n.route(data.start, data.end, blocked);
    let seconds = eta(n.atlas, path),
      last = seconds;
    if (data.garrison) {
      const width = widthFor(data.count),
        tracks = columns(n, path, width, blocked, data.objective);
      const firstRow = rowTiming(0, 0, 0, width).release;
      seconds = Math.min(...tracks.map((track) => completion(track, firstRow, 0))) / 1000;
      last =
        Math.max(
          ...tracks.map((track, col) => {
            const row = Math.floor((data.count - 1 - col) / width);
            return completion(
              track,
              rowTiming(0, row, col, width).release,
              data.objective ? 0 : row * RULES.spacing,
            );
          }),
        ) / 1000;
    }
    self.postMessage({ seq: data.seq, path, seconds, last });
  } catch (e) {
    self.postMessage({
      seq: data.seq,
      error: e instanceof Error ? e.message : 'Unreachable destination',
    });
  }
};
