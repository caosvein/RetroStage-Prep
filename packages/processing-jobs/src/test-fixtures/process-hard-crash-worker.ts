/**
 * RSP-5 test fixture: deliberately crashes the ENTIRE child OS process
 * via `process.abort()` -- a genuine, uncatchable native abort, not a
 * thrown JS error -- immediately upon receiving its start message, before
 * ever posting any protocol result. Proves the concrete host-process
 * failure-containment property `ProcessIsolatedJobRunner` exists for: the
 * host (the test runner itself, still executing further tests afterward)
 * observes this only as the child's own `"exit"` event with a
 * signal/abnormal exit code, never as damage to its own process.
 */
process.once("message", () => {
  process.abort();
});
