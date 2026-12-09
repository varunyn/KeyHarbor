import React, { useEffect, useLayoutEffect, useRef, useState } from "react";

import { useRendererTranslation } from "../renderer/providers";
import { Button } from "../renderer/ui/button";
import { PasswordInput } from "../renderer/ui/password-input";

const MULTILINE = /[\r\n]/u;

export const SecretValueField = ({
  disabled,
  onValueChange,
}: {
  disabled: boolean;
  onValueChange: (value: string) => void;
}) => {
  const { t } = useRendererTranslation();
  const input = useRef<HTMLInputElement>(null);
  const [multiline, setMultiline] = useState(false);

  useLayoutEffect(() => {
    input.current?.focus();
  }, []);

  useEffect(() => {
    if (disabled && input.current) {
      input.current.value = "";
    }
  }, [disabled]);

  const clear = () => {
    if (input.current) {
      input.current.value = "";
      input.current.focus();
    }
    setMultiline(false);
    onValueChange("");
  };

  return (
    <div className="mb-4 shrink-0 space-y-2">
      <label
        className="block text-[13px] font-semibold"
        htmlFor="approval-secret-value"
      >
        {t("approval.secretValue")}
      </label>
      <div className="flex items-center gap-2">
        <PasswordInput
          id="approval-secret-value"
          ref={input}
          autoComplete="off"
          spellCheck={false}
          showToggle={false}
          readOnly={multiline}
          disabled={disabled}
          aria-describedby="approval-secret-note"
          className="font-mono"
          onChange={(event) => onValueChange(event.currentTarget.value)}
          onPaste={(event) => {
            const value = event.clipboardData.getData("text/plain");
            if (MULTILINE.test(value)) {
              event.preventDefault();
              // Password inputs strip line breaks. Keep the pasted text out of the field.
              event.currentTarget.value = "********";
              setMultiline(true);
              onValueChange(value);
            }
          }}
        />
        {multiline && (
          <Button
            type="button"
            variant="secondary"
            disabled={disabled}
            onClick={clear}
          >
            {t("approval.clearSecretValue")}
          </Button>
        )}
      </div>
      <p
        className="text-muted-foreground text-[12px]"
        id="approval-secret-note"
        aria-live="polite"
      >
        {t(
          multiline
            ? "approval.multilineSecretPasted"
            : "approval.secretEntryNote"
        )}
      </p>
    </div>
  );
};
