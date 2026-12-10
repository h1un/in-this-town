"use client"

import { useCallback, useEffect, useRef, useState } from "react"

export type ToastMsg = { text: string; undo?: () => void; id: number }

// One toast at a time, 4.5s, with an optional undo button.
export function useToast() {
  const [toast, setToast] = useState<ToastMsg | null>(null)
  const seq = useRef(0)
  const show = useCallback((text: string, undo?: () => void) => setToast({ text, undo, id: ++seq.current }), [])
  const hide = useCallback(() => setToast(null), [])
  return { toast, show, hide }
}

export function Toast({ toast, hide, undoLabel }: { toast: ToastMsg | null; hide: () => void; undoLabel: string }) {
  useEffect(() => {
    if (!toast) return
    const timer = setTimeout(hide, 4500)
    return () => clearTimeout(timer)
  }, [toast, hide])

  return (
    <div role="status" aria-live="polite" className="pointer-events-none fixed inset-x-0 bottom-5 z-50 flex justify-center px-4">
      {toast && (
        <div key={toast.id} className="pointer-events-auto flex items-center gap-3 rounded-xl bg-foreground py-2 pr-2 pl-4 text-sm text-background shadow-lg">
          {toast.text}
          {toast.undo && (
            <button
              type="button"
              className="min-h-9 px-2 font-bold underline"
              onClick={() => {
                hide()
                toast.undo?.()
              }}
            >
              {undoLabel}
            </button>
          )}
        </div>
      )}
    </div>
  )
}
