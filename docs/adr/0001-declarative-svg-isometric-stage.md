# Use Declarative Depth-Sorted React SVG for the 2.5D Isometric Stage

We render the 2.5D Ligne Claire office **Floorplan**, **Stations**, **Props**, and **Agents** as declarative, keyed React `<svg>` components ordered by isometric depth (`u + v`), rather than switching to HTML5 Canvas/WebGL or mutating raw SVG strings via `innerHTML`. Crisp resolution-independent linework, live CSS theme-variable switching, and native per-element pointer hit-testing are central to the Ligne Claire art direction, while keyed React reconciliation eliminates the 60fps full-DOM string thrashing that previously dropped click events and reset CSS animations during **Agent** movement.

## Considered Options

- **Declarative keyed React `<svg>` components (Chosen)**: Preserves 1:1 vector fidelity with the prototype and v3.0 SVG asset kit, keeps native DOM click/hover events intact while **Agents** walk, and isolates re-renders to moving entities.
- **Imperative `innerHTML` string concatenation (Legacy prototype)**: Simple in a single HTML file, but recreates ~2,500 DOM nodes every 16ms during walks, breaking native clicks between `mousedown` and `mouseup` and resetting CSS keyframe animations.
- **HTML5 `<canvas>` / PixiJS / WebGL**: High raw sprite throughput, but loses CSS variable theming across vector strokes, requires manual offscreen hit-testing polygons for isometric furniture, and would require rasterizing or rewriting the bespoke Ligne Claire SVG icon and portrait library.
