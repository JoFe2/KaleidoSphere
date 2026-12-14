// node:test after hooks run FIFO. Release each acquired resource in reverse
// order even on partial setup or assertion failure: clients before listeners.
export function pairedCase(t, name) {
  const resources = new AsyncDisposableStack();
  const start = performance.now(); // Session-expiry tests freeze Date only.
  const phase = label => console.error(`[ks321:${name} +${Math.round(performance.now()-start)}ms] ${label}`);
  t.after(async () => {
    await resources.disposeAsync();
    phase('cleanup complete');
  });
  phase('setup started');
  return {
    phase,
    own(label, release) {
      resources.defer(async () => {
        phase(`closing ${label}`);
        await release();
        phase(`closed ${label}`);
      });
      phase(`acquired ${label}`);
    },
  };
}
