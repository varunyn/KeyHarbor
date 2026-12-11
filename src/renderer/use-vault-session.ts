import { useEffect, useLayoutEffect, useRef } from "react";

import type { VaultSessionSnapshot } from "../project/bridge";

export interface VaultSessionChange {
  snapshot: VaultSessionSnapshot;
  /** The last snapshot this hook accepted, or null before the first one. */
  previous: VaultSessionSnapshot | null;
  /** True when a previously seen session now reports a different active Vault. */
  vaultChanged: boolean;
}

interface VaultSessionHandlers {
  onChange: (change: VaultSessionChange) => void;
  /** Runs when the initial snapshot request fails; notifications remain authoritative. */
  onSnapshotError?: () => void;
}

/**
 * Tracks the main-process Vault session from its notifications and an initial snapshot,
 * ignoring transitions older than the latest one accepted.
 */
export const useVaultSession = (handlers: VaultSessionHandlers) => {
  const session = useRef<VaultSessionSnapshot | null>(null);
  const latestHandlers = useRef(handlers);
  useLayoutEffect(() => {
    latestHandlers.current = handlers;
  });

  useEffect(() => {
    let live = true;
    const accept = (snapshot: VaultSessionSnapshot) => {
      const previous = session.current;
      if (previous && snapshot.transitionId < previous.transitionId) {
        return;
      }
      session.current = snapshot;
      latestHandlers.current.onChange({
        previous,
        snapshot,
        vaultChanged:
          previous !== null &&
          (previous.activeVaultId || null) !== (snapshot.activeVaultId || null),
      });
    };
    const off = window.keyharbor.vault.onSessionStateChanged(accept);
    (async () => {
      try {
        const snapshot = await window.keyharbor.vault.sessionSnapshot();
        if (live) {
          accept(snapshot);
        }
      } catch {
        if (live) {
          latestHandlers.current.onSnapshotError?.();
        }
      }
    })();
    return () => {
      live = false;
      off();
    };
  }, []);

  return session;
};
