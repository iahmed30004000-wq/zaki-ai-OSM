// STUB — replaced whole by RE4c (the pro canvas and tool rail). Reachable only when `editor.pro` is ON.
import styles from '../editor.module.css';
import { Canvas } from './canvas/Canvas';
import { ToolRail } from './rail/ToolRail';
import { Panels } from './panels/Panels';
import { Minimap } from './minimap/Minimap';
import { Heatmap } from './heatmap/Heatmap';
import { WorkspaceMenu } from './workspaces/WorkspaceMenu';

export function ProEditor() {
  return (
    <div className={styles.stack} dir="rtl" data-testid="rules-editor-pro">
      <p className={styles.stub}>المحرر المحترف — قيد البناء.</p>
      <WorkspaceMenu />
      <ToolRail />
      <div className={styles.proGrid}>
        <Canvas />
        <div className={styles.stack}>
          <Panels />
          <Minimap />
          <Heatmap />
        </div>
      </div>
    </div>
  );
}
