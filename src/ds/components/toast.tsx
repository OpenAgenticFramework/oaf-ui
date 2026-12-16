// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/** Toasts: short notices announced politely; errors use `ApiErrorMessage` inside one. */
import { X } from "lucide-react";
import { Toast as ToastPrimitive } from "radix-ui";
import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from "react";
import { useT } from "../../i18n";
import { cn } from "../cn";

interface ToastItem {
  id: number;
  title: ReactNode;
  body?: ReactNode;
  tone?: "neutral" | "danger";
}

const ToastContext = createContext<((t: Omit<ToastItem, "id">) => void) | null>(null);

export function ToastProvider({ children }: { children: ReactNode }) {
  const t = useT();
  const [items, setItems] = useState<ToastItem[]>([]);
  const show = useCallback((item: Omit<ToastItem, "id">) => setItems((xs) => [...xs, { ...item, id: Date.now() + Math.random() }]), []);
  const value = useMemo(() => show, [show]);
  return (
    <ToastContext.Provider value={value}>
      <ToastPrimitive.Provider swipeDirection="right" label={t("ds.close")}>
        {children}
        {items.map((item) => (
          <ToastPrimitive.Root
            key={item.id}
            onOpenChange={(open) => !open && setItems((xs) => xs.filter((x) => x.id !== item.id))}
            className={cn(
              "relative grid gap-1 rounded-md border bg-surface p-4 pr-10 text-fg shadow-toast data-[state=open]:animate-in data-[state=open]:slide-in-from-right-full",
              item.tone === "danger" ? "border-danger" : "border-border",
            )}
          >
            <ToastPrimitive.Title className="text-sm font-semibold">{item.title}</ToastPrimitive.Title>
            {item.body && <ToastPrimitive.Description className="text-sm text-fg-muted">{item.body}</ToastPrimitive.Description>}
            <ToastPrimitive.Close aria-label={t("ds.close")} className="absolute top-3 right-3 rounded-sm text-fg-muted hover:text-fg">
              <X aria-hidden className="size-4" />
            </ToastPrimitive.Close>
          </ToastPrimitive.Root>
        ))}
        <ToastPrimitive.Viewport className="fixed right-0 bottom-0 z-toast flex w-full max-w-sm flex-col gap-2 p-4 outline-none" />
      </ToastPrimitive.Provider>
    </ToastContext.Provider>
  );
}

export function useToast(): (t: Omit<ToastItem, "id">) => void {
  const ctx = useContext(ToastContext);
  if (!ctx) throw new Error("useToast needs a <ToastProvider>");
  return ctx;
}
