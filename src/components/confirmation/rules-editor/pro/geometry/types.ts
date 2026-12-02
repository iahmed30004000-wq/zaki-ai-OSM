/** Plain geometry shared by the layout, the viewport, the hit-tester and the minimap. World units: x = minutes of the store's local day, y = lane units (`LANE_HEIGHT` per lane). */
export interface Point {
  x: number;
  y: number;
}
export interface Size {
  width: number;
  height: number;
}
export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}
