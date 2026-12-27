# Local slot build speed

A local slot build is `scripts/Stage-LocalRuntime.ps1` when no desktop file changed. The owner approves a change and waits for this build. This page says what makes it fast, what keeps it correct, and what was measured.

## How it works

1. **Merge:** each approved change is merged in the git store, with no checkout. `merges.json` remembers each result by its two commits, its approval time and its id. The build checkout then moves once.
2. **Build:** `scripts/local-build.ts` splits the build into a web half and a server half. A half is built only when its key changed. Both halves run at the same time.
3. **Smoke test:** it starts when the server half is there, next to the web build. The slot is published only after `[smoke] PASS`.
4. **Publish:** the new slot goes live first. Old slots are deleted after that.

## What keeps old code out

- **Half key:** the git hash of every tracked file, the `.env` files, the build variables and the Node version. Folders that never reach the half are left out by name in `local-build.ts`. A new folder counts until someone lists it there.
- **Input check:** each bundler writes down the repo files it read. A half that read a left-out file is not reused, and the log says so.
- **Uncommitted files:** a checkout with changes builds both halves and remembers nothing.
- **Output stamp:** a half counts as built only while its output file still has the same write time and size.
- **React Compiler cache:** the key is the file content, the module, the lockfile, `apps/web/vite.config.ts` and the Node version.
- **Licence list:** the key is the lockfile, the config, each notice file, each workspace manifest and the bundled package files.

`scripts/local-build.test.ts` proves that a changed file is never served from the cache.

## Only in a local build

These need `LEONIDAS_LOCAL_BUILD=1`, which the stager sets. A team release uses none of them.

- The caches above.
- No source maps. `T3CODE_WEB_SOURCEMAP=1` adds the web maps again.

## Start fresh

Delete `node_modules/.cache/leonidas` and `apps/web/node_modules/.cache/leonidas` in `local-runtime/build`. The next build takes about one minute.

## Measured on 2026-12-26

Wall seconds of a whole build, after a one-line change that brings one new approved change. Eight other approved changes were merged in. The smoke test passed in each run.

The paired series alternates old and new builds, so both sides see the same load. It is the fair comparison.

| Series                | Kind   | Runs                            | Median |
| --------------------- | ------ | ------------------------------- | ------ |
| Paired, old stager    | web    | 115.0, 95.3, 78.6, 90.5, 92.2   | 92.2   |
| Paired, new           | web    | 11.3, 14.8, 8.9, 11.1, 9.2      | 11.1   |
| Paired, old stager    | server | 87.2, 92.6, 80.6, 87.2, 84.2    | 87.2   |
| Paired, new           | server | 9.3, 9.2, 9.5, 10.0, 9.1        | 9.3    |
| Baseline (old stager) | web    | 104.4, 89.0, 114.8, 82.0, 111.5 | 104.4  |
| Baseline (old stager) | server | 88.9, 140.6, 83.7, 78.6, 84.1   | 84.1   |
| Final                 | web    | 18.1, 11.1, 21.1, 11.6, 24.3    | 18.1   |
| Final                 | server | 14.7, 13.1, 11.3, 9.7, 9.2      | 11.3   |

**The paired series gives 8.3 times faster for web and 9.4 times for server. The goal of 10 times is not met.** The owner's app built during three of the old runs. The separate baseline and final series give 5.8 and 7.4 times, but the computer was much busier in the final series: an old-style build of the owner's app took 181 s in the same minutes.

The step that blocks more speed is the smoke test. It starts the server twice and took 5.6 to 8.5 s in the paired series. A server change waits for it after a 2 s bundle. A web change runs it next to a web build of 6 to 8 s, so both must get shorter.

### Output checks

- **Cached against clean:** 1,083 files in `apps/server/dist` of a cached build and of a build with no cache are identical.
- **Team release:** a release build of the old and the new code gives 2,490 files each. All match except 6 source maps. Those 6 hold random names that the bundler makes on each run, and they match without the names. The old code gives different maps from run to run too.

### Kept

| Change                                                   | Before                      | After          |
| -------------------------------------------------------- | --------------------------- | -------------- |
| React Compiler cache                                     | Vite step 68 s              | 9.6 s          |
| Licence list reused                                      | 4 to 13 s                   | 0 s            |
| Unchanged half reused                                    | both halves built           | one half built |
| Smoke script ends after its PASS line                    | step 13 s                   | 5.3 s          |
| Merges in the git store, remembered                      | 5 s                         | 0.7 s          |
| Slot copy next to the smoke test, old slots deleted last | 3 s                         | 0.2 s          |
| No web source maps                                       | Vite step 8.2 s             | 6.1 s          |
| No server source maps                                    | bundle, copy and hash 2.7 s | 2.2 s          |

### Tried and dropped

| Change                                     | Result                                                     |
| ------------------------------------------ | ---------------------------------------------------------- |
| No web size report                         | 6.0 s to 5.9 s, under 5 percent                            |
| No server size report                      | about 0.1 s, under 5 percent                               |
| Start the bundler without the `vp` wrapper | about 0.1 s, not built                                     |
| Hard links between slots                   | not built: the app writes into the files of a running slot |
