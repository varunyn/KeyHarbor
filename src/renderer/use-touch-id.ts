import { useCallback, useEffect, useRef, useState } from "react";

import type { BridgeResult, TouchIdStatus } from "../project/bridge";

type TouchIdOperationResult = BridgeResult<{ status?: TouchIdStatus }>;

export interface UseTouchIdOptions {
  autoFetch?: boolean;
}

export const useTouchId = (options: UseTouchIdOptions = {}) => {
  const { autoFetch = true } = options;
  const [touchStatus, setTouchStatus] = useState<TouchIdStatus>({
    available: false,
    enabled: false,
  });
  const [busy, setBusy] = useState(false);
  const aliveRef = useRef(true);
  const busyRef = useRef(false);

  const setEnabled = useCallback(async (enabled: boolean) => {
    if (busyRef.current) {
      return { success: false } satisfies TouchIdOperationResult;
    }
    busyRef.current = true;
    setBusy(true);
    let result: TouchIdOperationResult;
    try {
      result = await window.keyharbor.touchId.setEnabled(enabled);
      const status = "status" in result ? result.status : undefined;
      if (aliveRef.current) {
        if (status) {
          setTouchStatus(status);
        } else if (result.success) {
          setTouchStatus((prev) => ({ ...prev, enabled }));
        }
      }
    } catch (error) {
      // Non-Error causes carry no message; callers show their own localized fallback.
      result =
        error instanceof Error
          ? { error: error.message, success: false }
          : { success: false };
    }
    busyRef.current = false;
    if (aliveRef.current) {
      setBusy(false);
    }
    return result;
  }, []);

  const unlock = useCallback(async () => {
    if (busyRef.current) {
      return { success: false } satisfies TouchIdOperationResult;
    }
    busyRef.current = true;
    setBusy(true);
    let result: TouchIdOperationResult;
    try {
      result = await window.keyharbor.touchId.unlock();
      const status = "status" in result ? result.status : undefined;
      if (aliveRef.current && status) {
        setTouchStatus(status);
      }
    } catch (error) {
      // Non-Error causes carry no message; callers show their own localized fallback.
      result =
        error instanceof Error
          ? { error: error.message, success: false }
          : { success: false };
    }
    busyRef.current = false;
    if (aliveRef.current) {
      setBusy(false);
    }
    return result;
  }, []);

  useEffect(() => {
    aliveRef.current = true;
    let live = true;
    const retire = () => {
      aliveRef.current = false;
    };
    if (autoFetch) {
      void (async () => {
        try {
          const status = await window.keyharbor.touchId.getStatus();
          if (live && aliveRef.current) {
            setTouchStatus(status);
          }
        } catch {
          if (live && aliveRef.current) {
            setTouchStatus({ available: false, enabled: false });
          }
        }
      })();
    }
    window.addEventListener("pagehide", retire);
    return () => {
      live = false;
      aliveRef.current = false;
      window.removeEventListener("pagehide", retire);
    };
  }, [autoFetch]);

  return {
    busy,
    setEnabled,
    setTouchStatus,
    touchStatus,
    unlock,
  };
};
