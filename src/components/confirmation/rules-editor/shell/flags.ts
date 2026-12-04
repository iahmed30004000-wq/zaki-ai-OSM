/**
 * THE ONE PLACE THAT SAYS WHETHER THE PRO EDITOR IS WIRED (RE3a). The shell draws the «محترف» choice only when this is `true`, and only then lets the per-user choice be `pro`:
 * a mode nobody can enter must not be offered, and a choice remembered from a build that had it must not open an empty canvas. RE4 flips this ONE line when the pro canvas
 * is mounted in the shell's `pro` slot — together with the test that pins the toggle.
 */
export const proEditorWired: boolean = true;
