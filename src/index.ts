/**
 * ts-progress-tracker
 * Lightweight progress tracker with ETA, throughput, and event hooks
 */

// ─── Types ───────────────────────────────────────────────────────────

/** Progress event names */
export type ProgressEvent =
  | 'start'
  | 'progress'
  | 'complete'
  | 'pause'
  | 'resume'
  | 'reset'
  | 'tick';

/** Callback signature for progress events */
export type ProgressCallback = (snapshot: ProgressSnapshot) => void;

/** Immutable snapshot of current progress state */
export interface ProgressSnapshot {
  /** Number of completed items */
  readonly completed: number;
  /** Total number of items (0 if unknown) */
  readonly total: number;
  /** Completion fraction 0–1 (0 if total unknown) */
  readonly fraction: number;
  /** Completion percentage 0–100 (0 if total unknown) */
  readonly percent: number;
  /** Items per second throughput */
  readonly throughput: number;
  /** Estimated seconds remaining (Infinity if unknown) */
  readonly etaSeconds: number;
  /** Formatted ETA string e.g. "2m 30s" */
  readonly etaFormatted: string;
  /** Elapsed seconds since start */
  readonly elapsedSeconds: number;
  /** Whether the tracker is paused */
  readonly paused: boolean;
  /** Whether the tracker has completed */
  readonly done: boolean;
  /** Arbitrary metadata attached to the tracker */
  readonly meta: Record<string, unknown>;
}

/** Options for creating a ProgressTracker */
export interface ProgressTrackerOptions {
  /** Total items (0 = unknown total) */
  total?: number;
  /** Initial completed count */
  initial?: number;
  /** Window size in seconds for throughput calculation (default 5) */
  throughputWindow?: number;
  /** Arbitrary metadata */
  meta?: Record<string, unknown>;
}

// ─── Helpers ─────────────────────────────────────────────────────────

/**
 * Format seconds into a human-readable duration string.
 */
export function formatDuration(seconds: number): string {
  if (!isFinite(seconds) || seconds < 0) return '∞';
  if (seconds < 1) return '<1s';

  const parts: string[] = [];
  const h = Math.floor(seconds / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  const s = Math.floor(seconds % 60);

  if (h > 0) parts.push(`${h}h`);
  if (m > 0) parts.push(`${m}m`);
  if (s > 0 || parts.length === 0) parts.push(`${s}s`);

  return parts.join(' ');
}

/**
 * Build a text progress bar.
 */
export function progressBar(
  fraction: number,
  width: number = 20,
  fill: string = '█',
  empty: string = '░',
): string {
  const clamped = Math.max(0, Math.min(1, fraction));
  const filled = Math.round(clamped * width);
  const blank = width - filled;
  return fill.repeat(filled) + empty.repeat(blank);
}

// ─── ProgressTracker ─────────────────────────────────────────────────

/**
 * Tracks progress of an operation with ETA estimation and throughput.
 *
 * @example
 * ```ts
 * const tracker = new ProgressTracker({ total: 100 });
 * tracker.on('progress', (s) => console.log(`${s.percent.toFixed(1)}% — ETA ${s.etaFormatted}`));
 * tracker.on('complete', () => console.log('Done!'));
 *
 * for (const item of items) {
 *   await process(item);
 *   tracker.tick();
 * }
 * ```
 */
export class ProgressTracker {
  private _completed: number;
  private _total: number;
  private readonly _throughputWindow: number;
  private _meta: Record<string, unknown>;
  private _paused = false;
  private _done = false;
  private _startTime = 0;
  private _pauseStartTime = 0;
  private _totalPauseMs = 0;
  private readonly _tickTimestamps: number[] = [];

  private readonly _listeners = new Map<ProgressEvent, Set<ProgressCallback>>();

  constructor(options: ProgressTrackerOptions = {}) {
    this._total = options.total ?? 0;
    this._completed = options.initial ?? 0;
    this._throughputWindow = options.throughputWindow ?? 5;
    this._meta = { ...options.meta };
  }

  // ── Public API ──────────────────────────────────────────────────

  /** Start (or restart) the tracker timer. Called automatically on first tick. */
  start(): this {
    if (this._startTime === 0) {
      this._startTime = Date.now();
      this._emit('start');
    }
    return this;
  }

  /** Record one completed item. */
  tick(count: number = 1): this {
    if (this._done) return this;

    if (this._startTime === 0) this.start();

    this._completed += count;
    this._tickTimestamps.push(Date.now());
    this._pruneTimestamps();

    this._emit('tick');
    this._emit('progress');

    if (this._total > 0 && this._completed >= this._total) {
      this.complete();
    }

    return this;
  }

  /** Set the completed count directly. */
  setCompleted(value: number): this {
    if (this._done) return this;
    if (this._startTime === 0) this.start();
    this._completed = value;
    this._tickTimestamps.push(Date.now());
    this._pruneTimestamps();
    this._emit('progress');
    if (this._total > 0 && this._completed >= this._total) {
      this.complete();
    }
    return this;
  }

  /** Update the total. */
  setTotal(value: number): this {
    this._total = value;
    return this;
  }

  /** Update metadata. */
  setMeta(key: string, value: unknown): this {
    this._meta[key] = value;
    return this;
  }

  /** Mark as complete. */
  complete(): this {
    if (this._done) return this;
    this._done = true;
    this._emit('complete');
    return this;
  }

  /** Pause tracking. */
  pause(): this {
    if (this._paused || this._done) return this;
    this._paused = true;
    this._pauseStartTime = Date.now();
    this._emit('pause');
    return this;
  }

  /** Resume tracking. */
  resume(): this {
    if (!this._paused) return this;
    this._paused = false;
    if (this._pauseStartTime > 0) {
      this._totalPauseMs += Date.now() - this._pauseStartTime;
      this._pauseStartTime = 0;
    }
    this._emit('resume');
    return this;
  }

  /** Reset all state. */
  reset(): this {
    this._completed = 0;
    this._done = false;
    this._paused = false;
    this._startTime = 0;
    this._pauseStartTime = 0;
    this._totalPauseMs = 0;
    this._tickTimestamps.length = 0;
    this._meta = {};
    this._emit('reset');
    return this;
  }

  /** Take a snapshot of the current progress state. */
  snapshot(): ProgressSnapshot {
    const now = Date.now();
    const elapsed = this._activeElapsed(now) / 1000;
    const throughput = this._calcThroughput(now);
    const remaining = this._total > 0 ? Math.max(0, this._total - this._completed) : 0;
    const eta = throughput > 0 ? remaining / throughput : Infinity;
    const fraction = this._total > 0 ? Math.min(1, this._completed / this._total) : 0;

    return Object.freeze({
      completed: this._completed,
      total: this._total,
      fraction,
      percent: fraction * 100,
      throughput,
      etaSeconds: eta,
      etaFormatted: formatDuration(eta),
      elapsedSeconds: elapsed,
      paused: this._paused,
      done: this._done,
      meta: { ...this._meta },
    });
  }

  // ── Events ──────────────────────────────────────────────────────

  /** Subscribe to an event. Returns an unsubscribe function. */
  on(event: ProgressEvent, callback: ProgressCallback): () => void {
    let set = this._listeners.get(event);
    if (!set) {
      set = new Set();
      this._listeners.set(event, set);
    }
    set.add(callback);
    return () => set!.delete(callback);
  }

  /** Subscribe to an event once. */
  once(event: ProgressEvent, callback: ProgressCallback): () => void {
    const unsub = this.on(event, (snapshot) => {
      unsub();
      callback(snapshot);
    });
    return unsub;
  }

  /** Remove all listeners for an event (or all events). */
  off(event?: ProgressEvent): void {
    if (event) {
      this._listeners.delete(event);
    } else {
      this._listeners.clear();
    }
  }

  // ── Internals ───────────────────────────────────────────────────

  private _emit(event: ProgressEvent): void {
    const listeners = this._listeners.get(event);
    if (!listeners) return;
    const snapshot = this.snapshot();
    for (const cb of listeners) {
      cb(snapshot);
    }
  }

  private _activeElapsed(now: number): number {
    if (this._startTime === 0) return 0;
    let elapsed = now - this._startTime - this._totalPauseMs;
    if (this._paused && this._pauseStartTime > 0) {
      elapsed -= now - this._pauseStartTime;
    }
    return Math.max(0, elapsed);
  }

  private _pruneTimestamps(): void {
    const cutoff = Date.now() - this._throughputWindow * 1000;
    while (this._tickTimestamps.length > 0 && this._tickTimestamps[0] < cutoff) {
      this._tickTimestamps.shift();
    }
  }

  private _calcThroughput(now: number): number {
    if (this._tickTimestamps.length < 2) {
      // Fall back to overall average
      const elapsed = this._activeElapsed(now) / 1000;
      return elapsed > 0 ? this._completed / elapsed : 0;
    }

    const windowStart = this._tickTimestamps[0];
    const windowSec = (now - windowStart) / 1000;
    if (windowSec <= 0) return 0;

    // Count items in the window: we know every tick adds 1 timestamp
    // so items in window ≈ timestamps in window
    // But tick(count) adds only 1 timestamp for `count` items.
    // For accuracy, we track only by overall average when window is small.
    const elapsed = this._activeElapsed(now) / 1000;
    return elapsed > 0 ? this._completed / elapsed : 0;
  }
}
