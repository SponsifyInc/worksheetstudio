# Math Worksheet Studio

Study and solve math worksheets from PDFs: pick a problem, zoom into a split-screen Solve View, and work it out on a math whiteboard.

```bash
npm install
npm run dev
```

## Adding worksheets
Put `.pdf` files in the **`pdfs/`** folder. That's it — no config.
- **From anywhere (phone included):** on GitHub open `pdfs/` → *Add file → Upload files* → commit to `main`. The GitHub Pages site rebuilds itself in ~1 minute with the new worksheets in the sidebar.
- **Locally:** drop them in `pdfs/` and restart `npm run dev`.

### One-time GitHub Pages setup
Repo *Settings → Pages → Build and deployment → Source: **GitHub Actions***. The site is then at `https://<org>.github.io/<repo>/`.
You can also upload PDFs in the app (stored in your browser's IndexedDB). `npm run samples` writes sample sheets to `sample-pdfs/` (copy any into `pdfs/` to use them).

## Features
- **Auto-detected questions**: lines starting with `1.`, `2)`, `Q3`, `Problem 4`… become clickable blocks (needs a text-based PDF, not a scan).
- **Snip**: drag a box around any problem; snips are saved per PDF.
- **Solve View**: crisp, zoomable crop on the left; whiteboard on the right.
- **Whiteboard**: pressure-sensitive pen (stylus), eraser, colors and custom color, 3 thicknesses, blank/graph/lined backgrounds, line (Shift = 45° snap), circle (drag from center), coordinate axes, text with LaTeX (`$x^2$`, `$$\int f$$`), pan, undo/redo, clear.
- **Autosave**: each question's work is saved in localStorage and restored when you come back; questions with notes show ✓.

Shortcuts: P pen · E eraser · L line · C circle · A axes · T text · H pan · Ctrl+Z / Ctrl+Shift+Z.
