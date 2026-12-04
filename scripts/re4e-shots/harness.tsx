import React, { useState } from 'react';
import { createRoot } from 'react-dom/client';
import { CoverageHeatmap } from '@/components/confirmation/rules-editor/pro/heatmap';
import { Minimap } from '@/components/confirmation/rules-editor/pro/minimap';
import { WorkspaceMenu, builtinBook } from '@/components/confirmation/rules-editor/pro/workspaces';
import { ZoomField } from '@/components/confirmation/rules-editor/pro/zoom';
import { INITIAL_VIEW, layoutOf, reduceView, type ViewState } from '@/components/confirmation/rules-editor/pro/model';
import { fitViewport, zoomAt } from '@/components/confirmation/rules-editor/pro/geometry/viewport';
import { seedWithGap, worldFor } from '@/components/confirmation/rules-editor/pro/ui.fixture';

/** A throw-away harness for the RE4e screenshots: the four pieces over a seeded world («موظفة N», no names, no server). Not part of the app. */
const SEED = seedWithGap();
const { grid, layout } = worldFor(SEED, { rules: 24, seats: 8 });
const phone = new URLSearchParams(location.search).get('phone') === '1';

function App() {
  const [vp, setVp] = useState(() => zoomAt(fitViewport(layout.world, { width: 900, height: 320 }), 3, 1, { x: 0, y: 0 }, layout.world));
  const [slice, setSlice] = useState(30);
  const [book, setBook] = useState(builtinBook());
  const [view, setView] = useState<ViewState>(INITIAL_VIEW);
  return (
    <div data-sys-theme="ops" dir="rtl" style={{ padding: 16, display: 'grid', gap: 12, maxInlineSize: phone ? 390 : 1100, background: 'var(--sys-background)', color: 'var(--sys-foreground)' }}>
      <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap', alignItems: 'start' }}>
        <ZoomField zoom={view.viewport.zoom} dispatch={(a) => setView((v) => reduceView(v, a))} />
        <WorkspaceMenu book={book} current={layoutOf(view)} onBookChange={setBook} onApply={(as) => setView((v) => as.reduce(reduceView, v))} />
      </div>
      <Minimap layout={layout} viewport={vp} width={phone ? 340 : 900} height={120} onViewportChange={setVp} />
      <CoverageHeatmap grid={grid} bucketMinutes={slice} onBucketMinutes={setSlice} defaultOpen />
    </div>
  );
}
createRoot(document.getElementById('root')!).render(<App />);
