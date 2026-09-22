/**
 * RSP-5 test fixture: exits cleanly (`process.exit(0)`) without ever
 * posting a terminal protocol result. Proves `CHILD_EXITED_WITHOUT_RESULT`
 * handling -- mirrors RSP-2D's own `silent-exit-worker.ts` fixture.
 */
process.once("message", () => {
  process.exit(0);
});
