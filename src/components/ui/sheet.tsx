"use client";

import * as Dialog from "@radix-ui/react-dialog";
import { useRef, type ComponentProps } from "react";

/**
 * The content of every dialog. Our dialogs are opened by state and not by a Dialog.Trigger, and
 * without a trigger Radix leaves the keyboard focus on nothing when one closes. This puts it back
 * on the control the person came from.
 */
export function Sheet(props: ComponentProps<typeof Dialog.Content>) {
  const from = useRef<HTMLElement | null>(null);
  return (
    <Dialog.Content
      {...props}
      onOpenAutoFocus={(e) => {
        from.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
        props.onOpenAutoFocus?.(e);
      }}
      onCloseAutoFocus={(e) => {
        props.onCloseAutoFocus?.(e);
        if (e.defaultPrevented || !from.current?.isConnected || from.current === document.body) return;
        e.preventDefault();
        from.current.focus();
      }}
    />
  );
}
