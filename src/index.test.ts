import {
  ProgressTracker,
  formatDuration,
  progressBar,
} from './index';

// ── formatDuration ─────────────────────────────────────────────────

describe('formatDuration', () => {
  it('returns ∞ for Infinity', () => {
    expect(formatDuration(Infinity)).toBe('∞');
  });

  it('returns ∞ for negative', () => {
    expect(formatDuration(-1)).toBe('∞');
  });

  it('returns <1s for sub-second', () => {
    expect(formatDuration(0.5)).toBe('<1s');
  });

  it('formats seconds only', () => {
    expect(formatDuration(45)).toBe('45s');
  });

  it('formats minutes and seconds', () => {
    expect(formatDuration(150)).toBe('2m 30s');
  });

  it('formats hours, minutes, seconds', () => {
    expect(formatDuration(3723)).toBe('1h 2m 3s');
  });

  it('formats hours and minutes (no seconds when 0)', () => {
    expect(formatDuration(3600)).toBe('1h');
  });
});

// ── progressBar ─────────────────────────────────────────────────────

describe('progressBar', () => {
  it('returns empty bar for 0', () => {
    expect(progressBar(0, 5)).toBe('░░░░░');
  });

  it('returns full bar for 1', () => {
    expect(progressBar(1, 5)).toBe('█████');
  });

  it('returns partial bar', () => {
    // 0.5 of 4 = 2 filled, 2 empty
    expect(progressBar(0.5, 4)).toBe('██░░');
  });

  it('clamps above 1', () => {
    expect(progressBar(2, 3)).toBe('███');
  });

  it('clamps below 0', () => {
    expect(progressBar(-1, 3)).toBe('░░░');
  });
});

// ── ProgressTracker ─────────────────────────────────────────────────

describe('ProgressTracker', () => {
  beforeEach(() => {
    jest.useFakeTimers();
    jest.setSystemTime(new Date('2026-01-01T00:00:00Z'));
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  describe('constructor', () => {
    it('creates tracker with defaults', () => {
      const t = new ProgressTracker();
      const s = t.snapshot();
      expect(s.completed).toBe(0);
      expect(s.total).toBe(0);
      expect(s.fraction).toBe(0);
      expect(s.done).toBe(false);
      expect(s.paused).toBe(false);
    });

    it('accepts options', () => {
      const t = new ProgressTracker({ total: 100, initial: 10, meta: { foo: 'bar' } });
      // start must be called for elapsed to begin
      t.start();
      const s = t.snapshot();
      expect(s.completed).toBe(10);
      expect(s.total).toBe(100);
      expect(s.percent).toBe(10);
      expect(s.meta).toEqual({ foo: 'bar' });
    });
  });

  describe('tick', () => {
    it('increments completed', () => {
      const t = new ProgressTracker({ total: 10 });
      t.tick();
      t.tick(3);
      expect(t.snapshot().completed).toBe(4);
    });

    it('auto-starts on first tick', () => {
      const t = new ProgressTracker();
      t.tick();
      expect(t.snapshot().elapsedSeconds).toBeGreaterThanOrEqual(0);
      expect(t.snapshot().completed).toBe(1);
    });

    it('completes when reaching total', () => {
      const t = new ProgressTracker({ total: 3 });
      const spy = jest.fn();
      t.on('complete', spy);
      t.tick(3);
      expect(t.snapshot().done).toBe(true);
      expect(spy).toHaveBeenCalledTimes(1);
    });

    it('ignores ticks after completion', () => {
      const t = new ProgressTracker({ total: 2 });
      t.tick(2);
      t.tick(5);
      expect(t.snapshot().completed).toBe(2);
    });
  });

  describe('setCompleted', () => {
    it('sets completed directly', () => {
      const t = new ProgressTracker({ total: 100 });
      t.setCompleted(42);
      expect(t.snapshot().completed).toBe(42);
      expect(t.snapshot().percent).toBe(42);
    });
  });

  describe('setTotal', () => {
    it('updates total', () => {
      const t = new ProgressTracker({ total: 10 });
      t.setTotal(50);
      expect(t.snapshot().total).toBe(50);
    });
  });

  describe('setMeta', () => {
    it('sets metadata', () => {
      const t = new ProgressTracker();
      t.setMeta('key', 'value');
      expect(t.snapshot().meta).toEqual({ key: 'value' });
    });
  });

  describe('pause / resume', () => {
    it('pauses and resumes', () => {
      const t = new ProgressTracker({ total: 100 });
      t.start();

      jest.advanceTimersByTime(1000);
      t.tick(10);

      t.pause();
      expect(t.snapshot().paused).toBe(true);

      jest.advanceTimersByTime(5000); // 5s paused — should not count
      t.resume();
      expect(t.snapshot().paused).toBe(false);

      // After resuming, elapsed should not include the 5s pause
      const elapsed = t.snapshot().elapsedSeconds;
      expect(elapsed).toBeGreaterThanOrEqual(1);
      expect(elapsed).toBeLessThan(3);
    });
  });

  describe('reset', () => {
    it('resets all state', () => {
      const t = new ProgressTracker({ total: 100 });
      t.start();
      t.tick(50);
      t.reset();
      const s = t.snapshot();
      expect(s.completed).toBe(0);
      expect(s.done).toBe(false);
      expect(s.paused).toBe(false);
      expect(s.elapsedSeconds).toBe(0);
    });
  });

  describe('events', () => {
    it('emits start on first tick', () => {
      const t = new ProgressTracker();
      const spy = jest.fn();
      t.on('start', spy);
      t.tick();
      expect(spy).toHaveBeenCalledTimes(1);
    });

    it('emits progress on tick', () => {
      const t = new ProgressTracker();
      const spy = jest.fn();
      t.on('progress', spy);
      t.tick();
      expect(spy).toHaveBeenCalledTimes(1);
    });

    it('emits tick on tick', () => {
      const t = new ProgressTracker();
      const spy = jest.fn();
      t.on('tick', spy);
      t.tick();
      expect(spy).toHaveBeenCalledTimes(1);
    });

    it('unsubscribes via returned function', () => {
      const t = new ProgressTracker();
      const spy = jest.fn();
      const unsub = t.on('tick', spy);
      unsub();
      t.tick();
      expect(spy).not.toHaveBeenCalled();
    });

    it('once fires only once', () => {
      const t = new ProgressTracker();
      const spy = jest.fn();
      t.once('tick', spy);
      t.tick();
      t.tick();
      expect(spy).toHaveBeenCalledTimes(1);
    });

    it('off removes specific event listeners', () => {
      const t = new ProgressTracker();
      const spy = jest.fn();
      t.on('tick', spy);
      t.off('tick');
      t.tick();
      expect(spy).not.toHaveBeenCalled();
    });

    it('off with no args clears all', () => {
      const t = new ProgressTracker();
      const spy1 = jest.fn();
      const spy2 = jest.fn();
      t.on('tick', spy1);
      t.on('progress', spy2);
      t.off();
      t.tick();
      expect(spy1).not.toHaveBeenCalled();
      expect(spy2).not.toHaveBeenCalled();
    });
  });

  describe('snapshot', () => {
    it('calculates fraction and percent', () => {
      const t = new ProgressTracker({ total: 200 });
      t.start();
      t.setCompleted(50);
      const s = t.snapshot();
      expect(s.fraction).toBe(0.25);
      expect(s.percent).toBe(25);
    });

    it('clamps fraction at 1', () => {
      const t = new ProgressTracker({ total: 10 });
      t.start();
      t.tick(20);
      expect(t.snapshot().fraction).toBe(1);
    });

    it('returns 0 fraction when total is 0', () => {
      const t = new ProgressTracker();
      t.start();
      t.tick(5);
      expect(t.snapshot().fraction).toBe(0);
    });

    it('snapshot is immutable (frozen)', () => {
      const t = new ProgressTracker({ total: 10 });
      t.start();
      const s = t.snapshot();
      expect(Object.isFrozen(s)).toBe(true);
    });
  });

  describe('throughput and ETA', () => {
    it('calculates throughput', () => {
      const t = new ProgressTracker({ total: 100 });
      t.start();

      // Simulate 10 items in 2 seconds = 5 items/s
      jest.advanceTimersByTime(2000);
      t.setCompleted(10);

      const s = t.snapshot();
      expect(s.throughput).toBeCloseTo(5, 1);
      expect(s.etaSeconds).toBeCloseTo(18, 0); // 90 remaining / 5 per sec = 18
    });

    it('returns Infinity ETA when total is 0', () => {
      const t = new ProgressTracker();
      t.start();
      t.tick();
      expect(t.snapshot().etaSeconds).toBe(Infinity);
      expect(t.snapshot().etaFormatted).toBe('∞');
    });
  });
});
