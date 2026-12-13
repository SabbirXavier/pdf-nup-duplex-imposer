# PDF N-UP Duplex Imposer — 2-UP, 4-UP, 6-UP, 8-UP, 16-UP & Custom `A × B` Grids

> **Print multiple PDF pages on one sheet (`2×2`, `2×3`, `2×4`, `3×2`, `4×2`, `4×4`, or any custom `1–8 × 1–8` grid) with exact front-and-back long-edge duplex alignment — 100% offline inside your browser.**

**Live Web App (GitHub Pages):** `https://sabbirxavier.github.io/pdf-nup-duplex-imposer/`  
**Guides & Tutorials:** `https://sabbirxavier.github.io/pdf-nup-duplex-imposer/guides/`

---

## Why PDF N-UP Duplex Imposer?

Standard PDF viewers only print simple sequential pages per sheet (`1–8` on the front, `9–16` on the back), which causes front and back pages to mismatch when you flip the paper over.

**PDF N-UP Duplex Imposer** solves this with exact **long-edge duplex imposition**:
- **Exact front-and-back alignment:** Odd pages sit directly opposite their matching even pages (`1` behind `2`, `3` behind `4`, `9` behind `10`) on A4 Landscape (`297 × 210 mm`) and A4 Portrait (`210 × 297 mm`) sheets.
- **All famous `A × B` grid layouts:** Presets for `1×2` (**2-UP**), `2×2` (**4-UP**), `2×3` & `3×2` (**6-UP**), `4×2` (**8-UP**), `4×3` (**12-UP**), `4×4` (**16-UP**), plus **custom Columns × Rows** up to `8×8` (**64-UP**).
- **Works with any printer:** Choose **Sheet-by-sheet** (`F1, B1, F2, B2`) for auto-duplex printers or **Manual batch flip** (`F1, F2, B1, B2` — or separate `Fronts` / `Backs` PDFs) for single-sided printers like the **Epson L130**.
- **Lossless vector PDF output:** Embeds original pages as PDF Form XObjects using `pdf-lib` (preserving fonts, vector diagrams, and text sharpness without rasterizing).
- **100% private & offline-first:** Runs entirely in your browser (`PDF.js` + `pdf-lib` + bundled fonts). Zero files are ever uploaded to a server.

---

## Supported N-UP Grid Combinations (`A × B`)

| N-UP Layout | Grid (`Cols × Rows`) | Pages per Side | Pages per Duplex Sheet | Recommended Paper Orientation | Best Use Case |
|---|---:|---:|---:|---|---|
| **2-UP** | `1 × 2` | 2 | 4 | A4 Portrait | Stacked handouts & half-sheet notes |
| **2-UP** | `2 × 1` | 2 | 4 | A4 Landscape | Side-by-side slides & reading spreads |
| **4-UP** | `2 × 2` | 4 | 8 | A4 Portrait / Landscape | Lecture slides, flashcards & study guides |
| **6-UP** | `2 × 3` | 6 | 12 | A4 Portrait | Compact 6-slide PowerPoint handouts |
| **6-UP** | `3 × 2` | 6 | 12 | A4 Landscape | 6-grid landscape study notes |
| **8-UP (Default)** | `4 × 2` | 8 | 16 | A4 Landscape | Standard 8-UP long-edge micro-booklets |
| **8-UP** | `2 × 4` | 8 | 16 | A4 Portrait | Vertical 8-grid micro-notes |
| **9-UP** | `3 × 3` | 9 | 18 | A4 Portrait / Landscape | 9-cell summary & revision sheets |
| **12-UP** | `4 × 3` / `3 × 4` | 12 | 24 | Landscape / Portrait | Dense documentation & index grids |
| **16-UP** | `4 × 4` | 16 | 32 | A4 Landscape / Portrait | Maximum-density cheat sheets |
| **Custom `A × B`** | `1–8 × 1–8` | `A × B` | `2 × A × B` | Landscape or Portrait | Any custom N-UP up to **64-UP** (`128` pages/sheet) |

---

## Standard 8-UP (`4 × 2`) Long-Edge Page Arrangement

For every physical sheet `k = 0, 1, 2, …` with `S = 16 × k + 1`:

```text
Physical Sheet 1 — Front (297 × 210 mm)       Physical Sheet 1 — Back (Flipped on 297 mm edge)
+------+------+------+------+                 +------+------+------+------+
|  1   |  3   |  5   |  7   |                 |  10  |  12  |  14  |  16  |
+------+------+------+------+                 +------+------+------+------+
|  9   |  11  |  13  |  15  |                 |  2   |  4   |  6   |  8   |
+------+------+------+------+                 +------+------+------+------+
```

- **Physical sheet count:** `Ceiling(Total Pages / (2 × Columns × Rows))`
- **Partial final sheets:** Unused cells remain clean white without duplicating pages or inserting blank trailing sheets.
- **Mixed page sizes & rotations:** Portrait, landscape, square, cropped (`CropBox`), and rotated (`90°`, `180°`, `270°`) source pages are centered and scaled proportionally inside each cell without distortion or cropping.

---

## Combined Export Order & Single-Sided Printer Tips (Epson L130)

1. **Sheet-by-sheet (`Front 1, Back 1, Front 2, Back 2…`)** — Default mode for automatic duplex printers, PDF viewers, or flipping one physical sheet at a time.
2. **Manual batch flip (`Front 1, Front 2…` then `Back 1, Back 2…`)** — Ideal for single-sided inkjet/laser printers (such as **Epson L130**): print all Fronts onto a stack, flip the stack once along the `297 mm` long edge, and print all Backs in one pass.
3. **Separate PDFs:** Export `Filename_NUP_Fronts.pdf` and `Filename_NUP_Backs.pdf` individually.

### Custom Margins & Epson L130 Tip
- Non-borderless A4 printers (such as the **Epson L130**) have a **3 mm minimum hardware margin** on all four edges (`291 × 204 mm` maximum printable area).
- Use the **`3 mm`** or **`5 mm`** margin preset in this app and print at **Actual Size / Default (100% scale)** with **Pages per sheet = 1** to prevent outer text from getting clipped.
- When exporting from **Microsoft Word (`.docx`)** to PDF for `8-UP` or `16-UP`, use **`4–10 mm`** Word margins so neighboring grid cells stay separated without wasting space.

---

## Run Locally (Windows & Cross-Platform)

### Windows Double-Click Launchers
- **Start:** Double-click [`start.bat`](./start.bat) — starts the local server on `http://localhost:5173/` and opens your browser automatically.
- **Stop:** Double-click [`end.bat`](./end.bat) — stops the background server cleanly.

### Command Line (`Node.js 22+`)
```bash
npm install
npm run dev      # Start local dev server at http://localhost:5173/
npm test         # Run unit & real-PDF verification tests (27 tests)
npm run build    # Type-check & build standalone static bundle in dist/
```

---

## Host for Free on GitHub Pages

Two simple options are included:

1. **Pre-built `gh-pages` branch (instant):** In GitHub go to **Settings → Pages → Build and deployment → Deploy from a branch**, select **`gh-pages`** and **`/ (root)`**, and save.
2. **GitHub Actions auto-deploy:** Copy [`docs/github-pages-deploy.yml`](./docs/github-pages-deploy.yml) to `.github/workflows/deploy.yml` in your repository (via the GitHub web editor or a PAT with `workflow` scope), then set **Settings → Pages → Source** to **GitHub Actions**. Every push to `main` automatically runs tests, builds `dist/`, and publishes your live site and guides.

---

## Tech Stack

- **TypeScript + Vite** (offline multi-page static build with local `@fontsource/ibm-plex-sans` & `@fontsource/ibm-plex-mono`)
- **[pdf-lib](https://pdf-lib.js.org/)** (lossless Form XObject vector PDF imposition)
- **[PDF.js (`pdfjs-dist`)](https://mozilla.github.io/pdf.js/)** (local worker, CMaps, ICC profiles, standard fonts & WASM image decoders)
- **[Vitest](https://vitest.dev/)** (automated math, error-handling, and coordinate-verified PDF output tests)

---

## License

Released under the [MIT License](./LICENSE).
