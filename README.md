# Math Worksheet Studio

Study and solve math worksheets from PDFs: pick a problem, zoom into a split-screen Solve View, and work it out on a math whiteboard.

```bash
npm install
npm run dev
```

## Adding worksheets
Drop `.pdf` files into the **`pdfs/`** folder. They are picked up automatically (rebuild/restart the dev server), no config needed.
You can also upload PDFs in the app (stored in your browser's IndexedDB). `npm run samples` regenerates the sample sheets.

## Features
- **Auto-detected questions**: lines starting with `1.`, `2)`, `Q3`, `Problem 4`… become clickable blocks (needs a text-based PDF, not a scan).
- **Snip**: drag a box around any problem; snips are saved per PDF.
- **Solve View**: crisp, zoomable crop on the left; whiteboard on the right.
- **Whiteboard**: pressure-sensitive pen (stylus), eraser, colors and custom color, 3 thicknesses, blank/graph/lined backgrounds, line (Shift = 45° snap), circle (drag from center), coordinate axes, text with LaTeX (`$x^2$`, `$$\int f$$`), pan, undo/redo, clear.
- **Autosave**: each question's work is saved in localStorage and restored when you come back; questions with notes show ✓.

Shortcuts: P pen · E eraser · L line · C circle · A axes · T text · H pan · Ctrl+Z / Ctrl+Shift+Z.
