import { useLayoutEffect, useSyncExternalStore } from "react";

export const COMPOSER_TYPING_IDLE_MS = 1500;

const EMPTY_HELD_REQUEST_IDS: ReadonlySet<string> = new Set();

export function createComposerTypingGuardState() {
  return {
    seen: new Set<string>(),
    held: new Set<string>(),
    focused: false,
    lastTypedAt: -Infinity,
  };
}

type TypingGuardEvent =
  | { type: "requests"; requestIds: readonly string[]; now: number }
  | { type: "type"; now: number }
  | { type: "focus" | "blur" | "send" | "idle" };

export function updateComposerTypingGuard(
  state: ReturnType<typeof createComposerTypingGuardState>,
  event: TypingGuardEvent,
) {
  switch (event.type) {
    case "requests": {
      const seen = new Set(state.seen);
      const held = new Set([...state.held].filter((id) => event.requestIds.includes(id)));
      for (const id of event.requestIds) {
        if (
          !seen.has(id) &&
          state.focused &&
          event.now - state.lastTypedAt < COMPOSER_TYPING_IDLE_MS
        ) {
          held.add(id);
        }
        seen.add(id);
      }
      return { ...state, seen, held };
    }
    case "type":
      return { ...state, lastTypedAt: event.now };
    case "focus":
      return { ...state, focused: true };
    case "blur":
    case "send":
    case "idle":
      return {
        ...state,
        held: new Set<string>(),
        lastTypedAt: -Infinity,
        focused: event.type === "blur" ? false : state.focused,
      };
  }
}

export interface ComposerTypingGuardClock {
  readonly now: () => number;
  readonly setTimeout: (callback: () => void, ms: number) => ReturnType<typeof setTimeout>;
  readonly clearTimeout: (handle: ReturnType<typeof setTimeout>) => void;
}

export interface ComposerTypingGuardController {
  readonly sync: (scope: string, requestIds: readonly string[]) => void;
  readonly onDraftChange: () => void;
  readonly onFocus: () => void;
  readonly onBlur: () => void;
  readonly onSend: () => void;
  readonly getHeldRequestIds: () => ReadonlySet<string>;
  readonly subscribe: (listener: () => void) => () => void;
  readonly dispose: () => void;
}

const DEFAULT_TYPING_GUARD_CLOCK: ComposerTypingGuardClock = {
  now: () => Date.now(),
  setTimeout: (callback, ms) => globalThis.setTimeout(callback, ms),
  clearTimeout: (handle) => globalThis.clearTimeout(handle),
};

function setsEqual(left: ReadonlySet<string>, right: ReadonlySet<string>): boolean {
  if (left.size !== right.size) return false;
  for (const item of left) {
    if (!right.has(item)) return false;
  }
  return true;
}

export function createComposerTypingGuardController(
  clock: ComposerTypingGuardClock = DEFAULT_TYPING_GUARD_CLOCK,
): ComposerTypingGuardController {
  let currentScope: string | null = null;
  let currentRequestsKey: string | null = null;
  let state = createComposerTypingGuardState();
  let heldSnapshot: ReadonlySet<string> = EMPTY_HELD_REQUEST_IDS;
  let idleTimeout: ReturnType<typeof setTimeout> | null = null;
  const listeners = new Set<() => void>();

  const clearIdleTimer = () => {
    if (idleTimeout === null) return;
    clock.clearTimeout(idleTimeout);
    idleTimeout = null;
  };

  const notify = () => {
    for (const listener of listeners) {
      listener();
    }
  };

  const commit = (nextState: ReturnType<typeof createComposerTypingGuardState>) => {
    const heldChanged = !setsEqual(heldSnapshot, nextState.held);
    state = nextState;
    if (heldChanged) {
      heldSnapshot = nextState.held.size === 0 ? EMPTY_HELD_REQUEST_IDS : new Set(nextState.held);
    }
    clearIdleTimer();
    if (state.held.size > 0) {
      const delayMs = Math.max(0, state.lastTypedAt + COMPOSER_TYPING_IDLE_MS - clock.now());
      idleTimeout = clock.setTimeout(() => {
        idleTimeout = null;
        commit(updateComposerTypingGuard(state, { type: "idle" }));
      }, delayMs);
    }
    if (heldChanged) {
      notify();
    }
  };

  return {
    sync: (scope, requestIds) => {
      const requestsKey = JSON.stringify(requestIds);
      if (currentScope === scope && currentRequestsKey === requestsKey) {
        return;
      }
      const baseState =
        currentScope === null || currentScope === scope
          ? state
          : { ...createComposerTypingGuardState(), focused: state.focused };
      currentScope = scope;
      currentRequestsKey = requestsKey;
      commit(
        updateComposerTypingGuard(baseState, {
          type: "requests",
          requestIds,
          now: clock.now(),
        }),
      );
    },
    onDraftChange: () => {
      commit(updateComposerTypingGuard(state, { type: "type", now: clock.now() }));
    },
    onFocus: () => {
      commit(updateComposerTypingGuard(state, { type: "focus" }));
    },
    onBlur: () => {
      commit(updateComposerTypingGuard(state, { type: "blur" }));
    },
    onSend: () => {
      commit(updateComposerTypingGuard(state, { type: "send" }));
    },
    getHeldRequestIds: () => heldSnapshot,
    subscribe: (listener) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    dispose: () => {
      clearIdleTimer();
    },
  };
}

export function useComposerHeldRequestIds(
  controller: ComposerTypingGuardController,
  scope: string,
  requestIds: readonly string[],
): ReadonlySet<string> {
  const heldRequestIds = useSyncExternalStore(
    controller.subscribe,
    controller.getHeldRequestIds,
    controller.getHeldRequestIds,
  );
  useLayoutEffect(() => {
    controller.sync(scope, requestIds);
  }, [controller, requestIds, scope]);
  return heldRequestIds;
}
