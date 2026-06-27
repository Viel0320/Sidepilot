type DebounceTimerApi = {
  clearTimeout(timer: number): void;
  setTimeout(callback: () => void, wait: number): number;
};

export function debounce<TArgs extends unknown[]>(
  callback: (...args: TArgs) => unknown | Promise<unknown>,
  wait: number,
  timerApi: DebounceTimerApi = globalThis
) {
  // Debounced Callback (Share delayed note-save behavior while preserving flush/cancel hooks used during panel teardown.)
  let timer = 0;
  let lastArgs: TArgs = [] as unknown as TArgs;
  const run = () => {
    timer = 0;
    return callback(...lastArgs);
  };
  const debounced = (...args: TArgs) => {
    lastArgs = args;
    timerApi.clearTimeout(timer);
    timer = timerApi.setTimeout(run, wait);
  };
  debounced.flush = async () => {
    if (!timer) return;
    timerApi.clearTimeout(timer);
    await run();
  };
  debounced.cancel = () => {
    timerApi.clearTimeout(timer);
    timer = 0;
    lastArgs = [] as unknown as TArgs;
  };
  return debounced;
}
