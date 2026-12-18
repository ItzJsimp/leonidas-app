# Build for every user (every agent, every provider)

Leonidas is a public app. Jake builds it on a machine full of his own data. Most users have none of it. Build each feature for **Alex**, then check it on Jake's setup.

## Alex, the reference user

- Windows 11. Installed from `Leonidas-Setup.exe`. Saw the one-time SmartScreen warning.
- No AIOS folder, no personal projects, no old threads.
- Signed in to zero or one provider. No API keys. No paid add-on.
- No Tailscale, no paired phone, no second device.
- Does not know Jake's names, folders or terms. Does not read docs first.
- An older Alex exists too: a user who updates and keeps threads and settings.
- Alex is a **ChatGPT dabbler**: has typed questions into ChatGPT, knows no AI terms, and fears breaking something. Teaching text uses plain words, short sentences, and defines each term the first time.

## Before you call work done

Say in your closing message, in one line, which of these applied and what you did:

1. **No AIOS:** the feature works, or shows a clean empty state, when no AIOS is loaded.
2. **No provider:** it works, or says what to connect, when the needed provider is not signed in.
3. **First run:** a new profile sees a clear first screen. No blank page, no error, no Jake data.
4. **Owner values:** no personal name, path, host, account or tailnet name in `apps/` or `packages/`. Load owner data from the user's AIOS at run time.
5. **Update:** an existing install keeps its data after the change. A schema or settings change needs a migration.
6. **Platform:** Windows works now. Do not add a path or shell rule that blocks macOS.

## Jake-only features

A feature only Jake needs (content, marketing, SimplyGersi tools) may ship to everyone. It must show a clean empty state when its data is missing. It must not name Jake's accounts or paths.

## Proof

- Run `node scripts/smoke.mjs --first-run`. It starts the server in an empty sandbox with no AIOS and no sign-ins, adds a project, restarts it, and checks that it boots both times. The merge queue runs it when setup, settings or AIOS-loading files change. It blocks the push when it fails.
- For a visual check, run `pwsh scripts/dev-isolated.ps1 -Mode web -FirstRun`.
- The pre-commit hook warns about owner values in `apps/` and `packages/`. A line that must keep one adds `allow-owner-value: <why>`.
