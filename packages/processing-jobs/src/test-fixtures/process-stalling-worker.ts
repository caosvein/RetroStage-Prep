/**
 * RSP-5 test fixture: deliberately blocks the event loop with a genuine
 * synchronous busy-wait (never yielding, never awaiting) for far longer
 * than any test timeout -- simulating a hostile/pathological large-JSON
 * parse that a cooperative "please stop" message could never interrupt.
 * Proves timeout/stall handling relies on OS-level termination
 * (`child.kill()`, escalating to `SIGKILL`), never on the child choosing
 * to stop -- mirrors RSP-2D's own `long-running-worker.ts` fixture, but
 * genuinely blocking rather than a cooperative `setTimeout` wait, since a
 * process-isolated child's realistic risk is synchronous CPU-bound work.
 */
process.once("message", () => {
  const deadline = Date.now() + 60_000;
  while (Date.now() < deadline) {
    // Deliberately busy -- no I/O, no timers, no yields.
  }
});
