import { useState } from "react";

import { useRendererTranslation } from "./providers";
import { Input } from "./ui/input";

/** Matches the main-process settings normalization range in minutes. */
const MIN_MINUTES = 1;
const MAX_MINUTES = 1440;

/** Edits the auto-lock timeout as a draft and saves only a validated value on blur or Enter. */
export const AutoLockTimeoutRow = ({
  value,
  onCommit,
}: {
  value: number;
  onCommit: (minutes: number) => void;
}) => {
  const { t } = useRendererTranslation();
  const [draft, setDraft] = useState(String(value));
  const [savedValue, setSavedValue] = useState(value);
  if (savedValue !== value) {
    setSavedValue(value);
    setDraft(String(value));
  }
  const commit = () => {
    const parsed = Math.trunc(Number(draft));
    if (!draft.trim() || !Number.isFinite(parsed)) {
      setDraft(String(value));
      return;
    }
    const minutes = Math.min(MAX_MINUTES, Math.max(MIN_MINUTES, parsed));
    setDraft(String(minutes));
    if (minutes !== value) {
      onCommit(minutes);
    }
  };
  return (
    <div
      className="border-border/60 flex flex-wrap items-center justify-between gap-4 border-b py-5 last:border-b-0"
      id="auto-lock-timeout-item"
    >
      <div className="flex flex-col gap-0.5">
        <span
          className="text-foreground text-sm font-medium"
          id="label-auto-lock-timeout"
        >
          {t("settings.autoLockTimeout")}
        </span>
      </div>
      <Input
        id="auto-lock-timeout-input"
        aria-labelledby="label-auto-lock-timeout"
        type="number"
        className="h-8 w-24 text-[13px]"
        min={MIN_MINUTES}
        max={MAX_MINUTES}
        value={draft}
        onChange={(event) => setDraft(event.target.value)}
        onBlur={commit}
        onKeyDown={(event) => {
          if (event.key === "Enter") {
            event.preventDefault();
            commit();
          }
        }}
      />
    </div>
  );
};
