"use client";

import { ToggleGroup } from "@base-ui/react/toggle-group";
import type { ReactNode } from "react";

export { ToggleGroup };
export { Toggle } from "@base-ui/react/toggle";

/** A controlled, single choice. Pressing the active toggle must never clear it. */
export function SingleToggleGroup<Value extends string>({
  value,
  onValueChange,
  onReselect,
  ...props
}: {
  value: Value;
  onValueChange: (value: Value) => void;
  onReselect?: (value: Value) => void;
  "aria-label": string;
  className?: string;
  children: ReactNode;
}) {
  return (
    <ToggleGroup<Value>
      {...props}
      value={[value]}
      onValueChange={([next], details) => {
        if (next === undefined) {
          details.cancel();
          onReselect?.(value);
          return;
        }
        onValueChange(next);
      }}
    />
  );
}
