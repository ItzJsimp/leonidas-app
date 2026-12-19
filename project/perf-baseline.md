# apps/web performance baseline

Date: 2026-12-19. Branch base: `main` at `8652c03deca`. Machine: Windows 11 PC. Tool: `vp` (Vite+).

**Result:** gzip total 9,341,276 bytes (8.91 MB) for 746 JS and CSS files. Median build time 112 s (vite) or 157 s (wall).

## Commands used

All build runs use the same command, from `apps/web` in a worktree whose path has no space:

```sh
vpr build
```

- `vpr build` runs the package script `vp build`.
- Sizes: Python `gzip.compress(bytes, 9)` over every `dist/assets/*.js` and `*.css` file (the `.br` files are not counted).
- Startup budget check: `node scripts/check-startup-budget.mjs`.
- First load: `vp preview --port 4173` serves `dist`. The Leonidas preview (Incognito profile) loads `http://localhost:4173/` at 390x844 and 1280x800. Numbers come from `performance.getEntriesByType('navigation')` and `'paint'`.

## Build runs

| Run        | Build time vite (s) | Build time wall (s) | JS+CSS files        | Raw (bytes) | Gzip (bytes) |
| ---------- | ------------------- | ------------------- | ------------------- | ----------- | ------------ |
| 1          | 110                 | 159                 | 746 (743 JS, 3 CSS) | 35,513,698  | 9,341,276    |
| 2          | 113                 | 157                 | 746                 | 35,513,698  | 9,341,276    |
| 3          | 112                 | 155                 | 746                 | 35,513,698  | 9,341,276    |
| **Median** | **112**             | **157**             | 746                 | 35,513,698  | 9,341,276    |

The output is the same in all 3 runs (bytes match). `dist` is 212,334 KB on disk, with the `.br` files.

## Largest chunks (gzip, from run 3)

| Chunk                          | Raw (bytes) | Gzip (bytes) |
| ------------------------------ | ----------- | ------------ |
| `app-core-BqnzWtxY.js`         | 2,726,987   | 849,963      |
| `heic-to-VOBAXtBH.js`          | 2,996,227   | 731,798      |
| `heic-to-DeD09f__.js`          | 2,995,227   | 731,408      |
| `chat-core-C4f15xmK.js`        | 1,749,800   | 562,304      |
| `wasm-S0UXjx1m.js`             | 622,369     | 232,055      |
| `wasm-BnjxR4X6.js`             | 622,367     | 232,053      |
| `emacs-lisp-B4R74twV.js`       | 779,921     | 197,182      |
| `PdfViewer-CwEKXCg3.js`        | 582,156     | 185,025      |
| `renderScheduler-BqZXriPr.js`  | 608,187     | 153,977      |
| `lucideIconByName-CmOYt83o.js` | 529,769     | 133,457      |

The full per-chunk list for the 746 files is not stored. Rebuild and run the same gzip step to get it.

Startup budget (`check-startup-budget.mjs`): PASS. 16 of 28 chunks, 1402.6 of 1520.0 KB brotli, 5555.3 of 6000.0 KB raw. Headroom is 117 KB brotli.

## First load in the preview (ms)

The server has no backend here, so the page shows the "Something went wrong. Primary environment" screen. These numbers measure the static shell only. Run 1 at each width is the first load. Runs 2 and 3 are reloads.

| Width           | Run | DOMContentLoaded | Load    | First paint (FCP) | Largest paint (LCP) |
| --------------- | --- | ---------------- | ------- | ----------------- | ------------------- |
| 390             | 1   | 361              | 377     | 112               | 524                 |
| 390             | 2   | 376              | 394     | 96                | 576                 |
| 390             | 3   | 325              | 340     | 44                | 468                 |
| **390 median**  |     | **361**          | **377** | **96**            | **524**             |
| 1280            | 1   | 363              | 379     | 100               | 512                 |
| 1280            | 2   | 332              | 348     | 40                | 512                 |
| 1280            | 3   | 344              | 361     | 56                | 516                 |
| **1280 median** |     | **344**          | **361** | **56**            | **512**             |

The preview browser does not throttle the CPU or the network. Treat the numbers as a local base, not as phone numbers.

## Problem found and fixed: the build failed in a path with a space

Fixed in commit `c31abbee2c9`. Before the fix, in the main checkout (its path has a space), `vp build` and `vpr build` both failed. The two runs took 2m 21s and 1m 50s.

```text
✓ 9517 modules transformed.
✗ Build failed
Error: ENOENT: no such file or directory, scandir '<main checkout>\apps\web\dist\assets'
  plugin: 'leonidas:precompress-brotli'
  hook: 'closeBundle'
```

- **Location:** `precompressBrotliPlugin().closeBundle` in `apps/web/vite.config.ts` (line 217).
- **Cause:** the alias for `@betteroffice/fonts-cjk` used `new URL(...).pathname`. On Windows that gives a path that starts with `/D:/` and holds `%20`. The bundler could not resolve it, and the brotli plugin hid the real error.
- **Fix:** the alias now uses `fileURLToPath`. In a worktree with a space in its path, `vpr build` fails without the fix and passes with it (1m 53s).
- **Baseline not re-measured:** the build numbers above come from a path with no space, before the fix. The sizes after the fix were not compared.

## Other limits

- Build time on this PC varies with other sessions. The 3 vite times (110, 113, 112 s) are close, but the machine was not idle.
- No before and after pair exists yet. Use the median values above as the "before" for later speed claims.
