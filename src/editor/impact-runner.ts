// Runs the impact test: the default content and the edited content, same seeds,
// in two Web Workers at once; on the main thread in small steps if workers are
// not allowed here.
import { MATCHUPS, playGame, summarize, type GameRow, type MatchupSummary } from '../bots/impact';
import { compileContent, type ContentSource } from '../content';
import { mapFromSource, type MapSource } from '../maps/format';
import ImpactWorker from './impact.worker?worker&inline';

export interface ImpactProgress { done: [number, number]; total: number; mode: 'worker' | 'main' }
export interface ImpactResult { base: MatchupSummary[]; edited: MatchupSummary[] }
export interface ImpactRun { cancel(): void }

export function runImpact(
  job: { edited: object; seeds: number; mapSource?: MapSource },
  onProgress: (p: ImpactProgress) => void,
  onDone: (r: ImpactResult) => void,
): ImpactRun {
  const total = MATCHUPS.length * job.seeds;
  const rows: [GameRow[], GameRow[]] = [[], []];
  let cancelled = false;
  let mode: ImpactProgress['mode'] = 'worker';
  const workers: Worker[] = [];
  const report = () => onProgress({ done: [rows[0].length, rows[1].length], total, mode });
  const finish = () => {
    if (cancelled || rows[0].length < total || rows[1].length < total) return;
    workers.forEach((w) => w.terminate());
    onDone({ base: summarize(rows[0]), edited: summarize(rows[1]) });
  };

  const onMain = () => {
    mode = 'main';
    workers.forEach((w) => w.terminate());
    workers.length = 0;
    rows[0] = [];
    rows[1] = [];
    const contents = [undefined, compileContent(job.edited as ContentSource)];
    const map = job.mapSource ? mapFromSource(job.mapSource) : undefined;
    const tasks: [number, GameRow['a'], GameRow['b'], number][] = [];
    for (const [a, b] of MATCHUPS) for (let s = 1; s <= job.seeds; s++) for (const k of [0, 1]) tasks.push([k, a, b, s]);
    const next = () => {
      if (cancelled) return;
      const t = tasks.shift();
      if (!t) return finish();
      rows[t[0]]!.push(playGame(t[1], t[2], t[3], contents[t[0]], map));
      report();
      setTimeout(next, 0);
    };
    report();
    setTimeout(next, 0);
  };

  try {
    [null, job.edited].forEach((source, k) => {
      const w = new ImpactWorker();
      let heard = false;
      w.onmessage = (e: MessageEvent<{ t: 'row'; row: GameRow } | { t: 'done' }>) => {
        heard = true;
        if (e.data.t === 'row') {
          rows[k]!.push(e.data.row);
          report();
        } else finish();
      };
      w.onerror = (e) => {
        e.preventDefault();
        if (!heard && mode === 'worker' && !cancelled) onMain();
      };
      w.postMessage({ source, mapSource: job.mapSource, seeds: job.seeds });
      workers.push(w);
    });
    report();
  } catch {
    onMain();
  }
  return {
    cancel() {
      cancelled = true;
      workers.forEach((w) => w.terminate());
    },
  };
}
