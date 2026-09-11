// RetroStage Prep — minimal renderer shell (RSP-1B).
//
// Deliberately no product/domain semantics (no asset processing, intake,
// translation, export, project persistence, or Maker-bridge UI). Just a
// styled placeholder proving the Electron + React shell renders.
export function App() {
  return (
    <main className="app-shell">
      <h1>RetroStage Prep</h1>
      <p className="app-shell__subtitle">Desktop application shell — RSP-1B</p>
    </main>
  );
}
