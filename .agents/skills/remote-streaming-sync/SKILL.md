---
name: "remote-streaming-sync"
description: "Fix lag and stutter in PC game streaming (Sunshine, Moonlight, Steam Link) and the link between two PCs (Tailscale, file sync). Use when a stream lags, drops frames, needs a codec choice, or two PCs cannot connect."
metadata:
  job: life
  scope: structural
  category: pc
  reach: aios
  distribution: portable
license: MIT
---

# Remote Streaming and Sync

Find the broken layer first. Most wasted time comes from tuning the encoder when the network is the problem.

Read the PC profile first: [`pc-profile`](../pc-profile/SKILL.md). Risk labels: [`risk-gates`](../pc-profile/references/risk-gates.md).

## Steps

1. **Check the host first.** Read the FPS on the host PC. A host that makes 45 FPS cannot stream 120. If the host is slow, use `game-optimization` and stop here.
2. **Read the stream overlay.** In Moonlight it opens with Ctrl+Alt+Shift+S. Do not guess the layer without it.

   | Reading | Layer |
   | --- | --- |
   | Packet loss above 0%, or jitter drops | Network (step 3) |
   | High host processing latency | Encode (step 4) |
   | High decode time | Decode (step 5) |
   | All low, still feels bad | Display or input: `peripherals-display-tuner` |

3. **Network.** Check that Tailscale is direct. Run `tailscale status`. A `relay` word means the traffic goes through a relay and latency will be high. `tailscale ping <peer>` confirms it. On one home network, connect by the local address. Prefer Ethernet on at least one side. Wi-Fi power saving and busy channels cause jitter.
4. **Encode (host).** Use the hardware encoder (NVENC, AMD or Intel). Software encoding is a fault. HEVC is a good default on new GPUs. Try AV1 at lower bitrates if both sides support it. Lower the bitrate before you lower the resolution.
5. **Decode (client).** A modern GPU decodes HEVC in hardware. High decode time usually means a power-saving state. Check that the power plan is not on a saving mode during a stream. Changing the plan is yellow: ask first and note the old plan so you can restore it.
6. **Frame pacing.** Cap the game frame rate to the stream frame rate. Set the stream rate to an exact divisor of the client screen refresh rate. Uncapped frames cause judder that more bitrate does not fix.
7. **Re-test.** Read the same overlay value and confirm it changed.

## File sync between PCs

Name the sync folder in the PC profile. If a request uses a folder that the profile does not list, say so and ask. Never move a sync folder without a copy and a check.

## Risk

- Green: client settings, bitrate, reading status.
- Yellow: power plan changes, service restarts, Tailscale access rules or exit nodes, moving a sync folder.
- Red: port forwarding, exposing a host to the internet.

## Never

- Tune the encoder before you read the overlay.
- Quote a latency or version from memory. Both change.
- Advise port forwarding. Use a private network such as Tailscale.
- Change 2 layers in one pass.

## Hand off

- Local FPS: `game-optimization`.
- Router, ISP or general network trouble: `fix-my-computer`.
- Input feel: `peripherals-display-tuner`.

## Done when

- The reply names the layer first, with the overlay number that shows it.
- One setting changed, old to new, and the same overlay reading shows the change.
