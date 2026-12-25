"use client";

import * as Dialog from "@radix-ui/react-dialog";
import { useEffect, useRef, useState } from "react";
import { Sheet } from "@/components/ui/sheet";

/** A question before something that cannot be taken back. The action is named by its verb, never "OK". */
export type Question = { title: string; body?: string; action: string; keep?: string; danger?: boolean };
type Open = Question & { answer: (yes: boolean) => void };

let show: ((q: Open) => void) | null = null;

/** Asks and waits. Resolves to false when the person closes the sheet in any other way. */
export function ask(question: Question): Promise<boolean> {
  return new Promise((answer) => (show ? show({ ...question, answer }) : answer(false)));
}

/** Mounted once, in the root layout. */
export function ConfirmHost() {
  const [open, setOpen] = useState<Open | null>(null);
  const current = useRef<Open | null>(null);
  useEffect(() => {
    show = (q) => {
      current.current?.answer(false);
      current.current = q;
      setOpen(q);
    };
    return () => {
      show = null;
    };
  }, []);
  const close = (yes: boolean) => {
    current.current?.answer(yes);
    current.current = null;
    setOpen(null);
  };

  return (
    <Dialog.Root open={!!open} onOpenChange={(o) => !o && close(false)}>
      <Dialog.Portal>
        <Dialog.Overlay className="scrim" />
        <Sheet role="alertdialog" className="sheet top-[24vh] w-[min(420px,calc(100vw-32px))] p-6" {...(open?.body ? {} : { "aria-describedby": undefined })}>
          <Dialog.Title className="title-2">{open?.title}</Dialog.Title>
          {open?.body ? <Dialog.Description className="mt-2 text-ink-2">{open.body}</Dialog.Description> : null}
          <div className="mt-6 flex flex-wrap justify-end gap-2">
            <button type="button" className="btn btn-secondary" onClick={() => close(false)}>
              {open?.keep ?? "Cancel"}
            </button>
            <button type="button" className={open?.danger === false ? "btn btn-primary" : "btn btn-danger"} onClick={() => close(true)}>
              {open?.action}
            </button>
          </div>
        </Sheet>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
