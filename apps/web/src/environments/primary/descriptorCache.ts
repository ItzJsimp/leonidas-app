import { EnvironmentId } from "@t3tools/contracts";

import type { PrimaryEnvironmentTarget } from "./target";

export const PRIMARY_ENVIRONMENT_DESCRIPTOR_CACHE_KEY = "leonidas:primary-env-descriptor:v1";

export interface CachedPrimaryEnvironmentDescriptor {
  readonly environmentId: EnvironmentId;
  readonly label: string;
}

interface StoredPrimaryEnvironmentDescriptor extends CachedPrimaryEnvironmentDescriptor {
  readonly key: string;
}

function primaryDescriptorCacheKey(target: PrimaryEnvironmentTarget): string {
  // Desktop allocates an ephemeral loopback port per launch, so key by the
  // single local profile rather than the transient port number.
  return target.source === "desktop-managed" ? "desktop-primary" : target.target.httpBaseUrl;
}

export function readCachedPrimaryEnvironmentDescriptor(
  target: PrimaryEnvironmentTarget,
): CachedPrimaryEnvironmentDescriptor | null {
  if (typeof window === "undefined") {
    return null;
  }
  try {
    const raw = window.localStorage?.getItem(PRIMARY_ENVIRONMENT_DESCRIPTOR_CACHE_KEY);
    if (!raw) {
      return null;
    }
    const parsed = JSON.parse(raw) as Partial<StoredPrimaryEnvironmentDescriptor> | null;
    if (
      !parsed ||
      parsed.key !== primaryDescriptorCacheKey(target) ||
      typeof parsed.environmentId !== "string" ||
      parsed.environmentId.trim().length === 0 ||
      typeof parsed.label !== "string" ||
      parsed.label.trim().length === 0
    ) {
      return null;
    }
    return {
      environmentId: EnvironmentId.make(parsed.environmentId),
      label: parsed.label,
    };
  } catch {
    return null;
  }
}

export function writeCachedPrimaryEnvironmentDescriptor(
  target: PrimaryEnvironmentTarget,
  descriptor: CachedPrimaryEnvironmentDescriptor,
): void {
  if (typeof window === "undefined") {
    return;
  }
  try {
    const payload: StoredPrimaryEnvironmentDescriptor = {
      key: primaryDescriptorCacheKey(target),
      environmentId: descriptor.environmentId,
      label: descriptor.label,
    };
    window.localStorage?.setItem(PRIMARY_ENVIRONMENT_DESCRIPTOR_CACHE_KEY, JSON.stringify(payload));
  } catch {
    // Storage can be blocked in private browsing modes.
  }
}

export function clearCachedPrimaryEnvironmentDescriptor(): void {
  if (typeof window === "undefined") {
    return;
  }
  try {
    window.localStorage?.removeItem(PRIMARY_ENVIRONMENT_DESCRIPTOR_CACHE_KEY);
  } catch {
    // Storage can be blocked in private browsing modes.
  }
}
