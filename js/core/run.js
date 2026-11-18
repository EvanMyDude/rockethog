// The shape of a run, as a small state machine with no side effects:
//   title -> playing <-> paused -> dead -> playing ...
// Time never appears here; the caller says what happened.

export const newRun = () => ({ phase: 'title', seed: null, result: null });

// event = { type: 'start' | 'restart', seed } | { type: 'pause' } | { type: 'blur' }
//       | { type: 'died', result } | { type: 'title' }
export function runStep(run, event) {
  switch (event.type) {
    case 'start':
      return run.phase === 'title' || run.phase === 'dead' ? { phase: 'playing', seed: event.seed, result: null } : run;
    case 'restart':
      return { phase: 'playing', seed: event.seed, result: null };      // R works from any state
    case 'pause':
      if (run.phase === 'playing') return { ...run, phase: 'paused' };
      if (run.phase === 'paused') return { ...run, phase: 'playing' };
      return run;
    case 'blur':
      return run.phase === 'playing' ? { ...run, phase: 'paused' } : run;
    case 'died':
      return run.phase === 'playing' ? { ...run, phase: 'dead', result: event.result } : run;
    case 'title':
      return newRun();
    default:
      return run;
  }
}

export const isLive = (run) => run.phase === 'playing';
