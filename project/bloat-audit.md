# Bloat audit: apps/web and packages/shared

Date: 2026-12-19. Read-only. No source file changed.

**Scope check.** Dirty paths (`review-budget.md`, `task-completer.lnk`, `task-tab-redesign.md`) are outside both packages. Running threads were listed with `leo_thread_list`. None names a file in `apps/web` or `packages/shared`. Re-run the proof commands before you delete, because other threads edit this tree.

**Overall.** The repo is already lean. `knip` reports one unused export in `apps/web` and one in `packages/shared`. It reports no unused dependency or file. About 135 lines can go. Most of that is one dead module.

Proof results below come from this session. Paths are repo-relative to `projects/leonidas-app`.

## Ranked findings

| #   | Finding                                                                | Lines saved     | Status                                  |
| --- | ---------------------------------------------------------------------- | --------------- | --------------------------------------- |
| 1   | Delete `packages/shared/src/dateTime.ts` and its test                  | 129             | proven                                  |
| 2   | Merge 6 copies of `errorText` and 5 copies of `unwrap` into one helper | about 30        | proven (identical bodies)               |
| 3   | Merge 5 identical `isRecord` copies                                    | about 12        | proven                                  |
| 4   | Merge `DAY_MS` and `HOUR_MS` copies                                    | about 12        | proven (names), unproven (values equal) |
| 5   | Drop 3 unused `export` keywords                                        | 0 (smaller API) | proven                                  |

### 1. Dead module `dateTime` (129 lines)

- **Files:** `packages/shared/src/dateTime.ts` (37), `dateTime.test.ts` (92), and the `./dateTime` entry in `packages/shared/package.json` (L490).
- **Proof command:** `git grep -n "dateTime['\"]" -- apps packages scripts ':!packages/shared/package.json'`
- **Result:** no matches. Only `package.json` names it. A scan of all 32,200 tracked files for `@t3tools/shared/<module>` found two modules with no outside importer: `dateTime` and `codexFileCitations`.
- **Not removable:** `codexFileCitations` (56 lines) is imported by `codexMarkdownDirectives.ts:17`. Proof: `git grep -n codexFileCitations -- packages apps ':!*.test.ts' ':!packages/shared/package.json'`.
- **Note:** `knip` does not flag `dateTime`, because it treats `package.json` subpath exports as entry points. Only the import scan finds it.

### 2. Copy-pasted `unwrap` and `errorText` (about 30 lines)

- **Files:** `components/chat/ComposerSavedItems.tsx:100,104`, `components/chat/UserMessageMoreMenu.tsx:22,27`, `components/images/useImages.ts:59,64`, `components/settings/useLocalModels.ts:23,28`, `components/systemCare/useSystemCare.ts:21,26`, and `components/settings/ModelCompareCard.tsx:16` (`errorText` only). All under `apps/web/src/`.
- **Proof command:** `git grep -nE -A3 "(const|function) (unwrap|errorText)\b" -- apps/web/src`
- **Result:** the bodies are the same. `unwrap` throws `squashAtomCommandFailure(result)` on `Failure`, else returns `result.value`. `errorText` returns `error.message` or `String(error)`.
- **Fix:** one `apps/web/src/lib/atomCommand.ts` with both functions. Each file imports it. This also drops five `squashAtomCommandFailure` and `AtomCommandResult` imports.

### 3. Identical `isRecord` copies (about 12 lines)

- **Files:** `apps/web/src/components/device/deviceFold.ts:21`, `apps/web/src/openVsxThemes.ts:113`, `apps/web/src/themePalette.ts:115`, `apps/web/src/vscodeThemeImport.ts:18`, `packages/shared/src/relaySigning.ts:1`, `packages/shared/src/thirdPartyLicenses.ts:16`.
- **Proof command:** `git grep -nE -A2 "(const|function) isRecord" -- apps/web/src packages/shared/src`
- **Result:** all six check `typeof value === "object" && value !== null && !Array.isArray(value)`.
- **Do not merge:** `apps/web/src/components/device/deviceHubApi.ts:59` accepts arrays. Its meaning differs.
- **Fix:** export one `isRecord` from `packages/shared/src/Struct.ts` and import it. Keep `relaySigning.ts` standalone if it must not import other shared files.

### 4. Repeated time constants (about 12 lines)

- **Files:** `DAY_MS` is declared in 13 files, for example `components/Sidebar.snooze.ts`, `components/calendar/calendar.logic.ts`, `timestampFormat.ts`. `HOUR_MS` is in 4 files, including `packages/shared/src/usageForecast.ts` and `usageFormat.ts`.
- **Proof command:** `git grep -nE "^(export )?const (DAY_MS|HOUR_MS)\b" -- apps/web/src packages/shared/src`
- **Result:** 13 and 4 declarations. I did not check that every value is the same, so the equal-value claim is unproven.
- **Fix:** one `packages/shared/src/time.ts`. Low value per line. Do it last.

### 5. Unused `export` keywords (0 lines)

- `DiffWorkerError` in `apps/web/src/components/DiffWorkerPoolProvider.tsx:11`. Other uses are in the same file and a browser test that matches the tag string only.
- `RemotePairingCodeMissingError` and `RemotePairingTargetError` in `packages/shared/src/remote.ts:54,63`. Used inside the file. `remote.test.ts:197` matches the tag string.
- **Proof command:** `npx --no-install knip --workspace apps/web --exports --reporter compact` and the same for `--workspace packages/shared`.
- **Result:** one unused export in each workspace, as above.

## Unproven (not checked)

- **`formatUsd`, `formatCount`:** declared in `images/catalog.logic.ts`, `marketing/marketing.logic.ts`, `lib/switchCost.ts` and `shared/usageFormat.ts`. I did not read the bodies. They may differ on rounding.
- **`openDatabase`:** three IndexedDB openers in `assets/projectFaviconCache.ts`, `connection/storage.ts`, `wallpaper/customWallpaperStore.ts`. Not read.
- **Build check:** I ran no build, typecheck or test. The performance gate does not apply, because no code changed. Run it for each removal below.
- **Large files:** I did not outline individual large files. The duplicate scan used declaration names, not the code-skimmer outline.

## Safe removal order

1. Finding 5. It changes no behavior.
2. Finding 1. Delete the module, its test and the `package.json` entry. Run `vp test run packages/shared` and `pnpm knip:check`.
3. Finding 3. Small and identical.
4. Finding 2. Touches six UI files. Run the tests for each file.
5. Finding 4. Last, once you confirm the values match.

## Removal result (2026-12-19, branch `task/bloat-audit`)

- **Done:** findings 5, 1, 3 and 2. Net: 98 lines deleted, 18 added across 16 files, plus the report.
- **Finding 5:** `RemotePairingTargetError` (const and type) had no use at all after the `export` came off. I deleted it (9 lines). `DiffWorkerError` and `RemotePairingCodeMissingError` stay, unexported.
- **Finding 4 skipped:** all 17 values are equal. A shared constant swaps one declaration line for one import line, so it saves 0 lines.
- **Checks run:** `vp test run` on 6 touched test files: 113 passed. `tsc-rs --noEmit` in `packages/shared` and `apps/web`: exit 0. `vp lint` on 15 files: 6 errors, all in untouched code (`useCallback`, `setState` in effect).
- **Not run:** `pnpm knip:check`, the full test suite, and a browser check of the Images, Models and System Care panels.
