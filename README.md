# ts-progress-tracker

> Lightweight TypeScript progress tracker with ETA calculation, throughput metrics, and event hooks for CLI apps and long-running tasks.

## Install

```bash
npm install ts-progress-tracker
```

## Features

- ✅ **ETA estimation** — predicts time remaining based on throughput
- ✅ **Throughput calculation** — items/second with sliding window
- ✅ **Event system** — subscribe to `start`, `tick`, `progress`, `complete`, `pause`, `resume`, `reset`
- ✅ **Pause & resume** — accurately tracks active time only
- ✅ **Unknown totals** — works with or without a known total
- ✅ **Snapshot API** — immutable state snapshots for reactive UIs
- ✅ **CLI helpers** — `progressBar()` and `formatDuration()` utilities
- ✅ **Zero dependencies** — no runtime deps, tiny footprint
- ✅ **TypeScript strict mode** — full type safety

## Quick Start

```typescript
import { ProgressTracker, progressBar } from 'ts-progress-tracker';

const tracker = new ProgressTracker({ total: 100 });

tracker.on('progress', (s) => {
  process.stdout.write(`\r${progressBar(s.fraction, 30)} ${s.percent.toFixed(1)}% ETA: ${s.etaFormatted}`);
});

tracker.on('complete', () => {
  console.log('\n✅ Done!');
});

for (const item of items) {
  await processItem(item);
  tracker.tick();
}
```

## API

### `new ProgressTracker(options?)`

| Option | Type | Default | Description |
|--------|------|---------|-------------|
| `total` | `number` | `0` | Total items (0 = unknown) |
| `initial` | `number` | `0` | Starting completed count |
| `throughputWindow` | `number` | `5` | Sliding window seconds for throughput |
| `meta` | `Record<string, unknown>` | `{}` | Arbitrary metadata |

### Methods

| Method | Description |
|--------|-------------|
| `tick(count?)` | Record completed items |
| `setCompleted(n)` | Set completed count directly |
| `setTotal(n)` | Update total |
| `setMeta(key, value)` | Update metadata |
| `start()` | Start timer (auto-called on first tick) |
| `pause()` | Pause tracking |
| `resume()` | Resume tracking |
| `complete()` | Mark as complete |
| `reset()` | Reset all state |
| `snapshot()` | Get immutable `ProgressSnapshot` |
| `on(event, cb)` | Subscribe to events |
| `once(event, cb)` | Subscribe once |
| `off(event?)` | Remove listeners |

### `ProgressSnapshot`

| Field | Type | Description |
|-------|------|-------------|
| `completed` | `number` | Items completed |
| `total` | `number` | Total items (0 if unknown) |
| `fraction` | `number` | 0–1 completion |
| `percent` | `number` | 0–100 |
| `throughput` | `number` | Items/second |
| `etaSeconds` | `number` | Estimated seconds remaining |
| `etaFormatted` | `string` | Human ETA e.g. "2m 30s" |
| `elapsedSeconds` | `number` | Active seconds elapsed |
| `paused` | `boolean` | Currently paused |
| `done` | `boolean` | Completed |
| `meta` | `Record<string, unknown>` | Metadata copy |

### Helpers

- `formatDuration(seconds)` — Format seconds as `"1h 2m 3s"`
- `progressBar(fraction, width?, fill?, empty?)` — Build a text progress bar

## License

MIT © AVANT-ICONIC
