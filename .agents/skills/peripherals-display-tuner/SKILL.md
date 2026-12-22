---
name: "peripherals-display-tuner"
description: "Tune the keyboard, mouse, monitor and audio chain on a PC: key actuation, polling rate, refresh rate, colour, microphone path. Use when input feels wrong, a monitor looks wrong, or audio is noisy."
metadata:
  job: life
  scope: structural
  category: pc
  reach: aios
  distribution: portable
license: MIT
---

# Peripherals and Display Tuner

Tune what the user touches and sees. One device, one setting, one test.

Read the PC profile first: [`pc-profile`](../pc-profile/SKILL.md). Risk labels: [`risk-gates`](../pc-profile/references/risk-gates.md).

## Steps

1. **Name the device and the symptom** in one line.
2. **Read the current value** from the device software or Windows. Do not quote it from memory. Profile values change each time the user tunes.
3. **Change one setting one step.** Never change 2 settings in the same pass.
4. **Test with real use** for a full session, not a typing test or a short check.
5. **Write the result** in the profile: the setting, old to new, and the user's verdict.

## Adjustable-actuation keyboards

Two settings matter: actuation point (how far a key moves before it registers) and rapid trigger sensitivity (how far it must move back before it resets). Do not change both in one pass.

- Double letters: raise rapid trigger sensitivity first, then look at actuation.
- Keys need a hard press: lower actuation in 0.1 mm steps.

| Use | Actuation | Rapid trigger |
| --- | --- | --- |
| Typing | 1.5 to 2.0 mm | Off, or 0.4 mm |
| Mixed | 1.2 to 1.5 mm | 0.25 to 0.35 mm |
| Competitive shooters | 0.8 to 1.2 mm | 0.10 to 0.20 mm |

These ranges are common starting points, not tested values. Check the keyboard maker's guide, and let the user's feel decide.

Below about 0.8 mm, resting fingers start to trigger keys. Features that resolve opposing keys (SOCD) are banned or limited in some games. Say that the rule may have changed, and tell the user to check the game's rules.

## Mouse

- Polling rate: 1000 Hz is a good default. Higher rates cost CPU time for under 1 ms of gain.
- DPI: pick one value and keep it. Change the in-game sensitivity instead.
- Turn off "Enhance pointer precision" for games.

## Display

- Run each monitor at its native resolution and its top refresh rate. Windows can fall back to 60 Hz after a GPU driver update. Check after each install.
- Turn on variable refresh rate (G-Sync or FreeSync). Cap the frame rate a few FPS below the refresh rate.
- A panel stuck at a low resolution: check in this order: the cable (an old cable cannot carry the mode), the input port mode on the TV or monitor, the graphics driver, then the Windows display scale.

## Audio chain

The path is: microphone, Windows input device, one processing step, app. Use only one noise-removal layer. Two layers make a thin, wavy sound. Check the Windows input level and the app input level.

## Risk

- Green: device profile values, DPI, polling rate, refresh rate, Windows sound settings.
- Yellow: firmware updates, beta channels, monitor factory reset. Ask first. Note the current firmware version and the vendor's rollback path before you start.

## Never

- Claim a peripheral setting raises FPS. Input devices change latency and feel.
- Quote a current profile value from memory.
- Invent a number for a taste choice. Say it is a taste choice.

## Hand off

- Sensitivity, field of view and key binds inside a game: `game-optimization`.
- USB, driver or power problems: `fix-my-computer`.
- Input lag only during a stream: `remote-streaming-sync`.

## Done when

- The reply states the device, the setting, old to new, and how to confirm it.
- The user tested it in real use, and the profile has one new line.
