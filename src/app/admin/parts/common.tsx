"use client";
import { createContext, ReactNode, useContext, useEffect, useState } from "react";
import { api } from "@/lib/client";
import { Btn } from "@/components/ui";

export interface ActCtx {
  act: (action: string, payload?: Record<string, unknown>, opts?: { quiet?: boolean }) => Promise<Record<string, unknown> | null>;
  confirm: (o: ConfirmOpts) => Promise<string | null>;
  reload: () => void;
}
export interface ConfirmOpts {
  title: string;
  body: ReactNode;
  confirmLabel: string;
  danger?: boolean;
  input?: { label: string; placeholder?: string; required?: boolean; mustEqual?: string };
}

export const Ctx = createContext<ActCtx | null>(null);
export const useAdmin = () => useContext(Ctx)!;

export function useConfirmDialog() {
  const [state, setState] = useState<(ConfirmOpts & { resolve: (v: string | null) => void }) | null>(null);
  const [text, setText] = useState("");
  const confirm = (o: ConfirmOpts) =>
    new Promise<string | null>((resolve) => {
      setText("");
      setState({ ...o, resolve });
    });
  const close = (v: string | null) => {
    state?.resolve(v);
    setState(null);
  };
  const okDisabled = !!state?.input && ((state.input.required && !text.trim()) || (state.input.mustEqual !== undefined && text !== state.input.mustEqual));
  const view = state && (
    <div role="dialog" aria-modal="true" className="fixed inset-0 z-50 flex items-center justify-center bg-night/80 p-4" onClick={() => close(null)}>
      <div className="w-full max-w-lg rounded-xl border border-rule bg-navy p-6" onClick={(e) => e.stopPropagation()}>
        <h2 className="text-lg font-semibold">{state.title}</h2>
        <div className="mt-2 text-sm leading-relaxed text-muted">{state.body}</div>
        {state.input && (
          <div className="mt-4">
            <label htmlFor="confirm-input">{state.input.label}</label>
            <input id="confirm-input" autoFocus value={text} placeholder={state.input.placeholder} onChange={(e) => setText(e.target.value)} />
          </div>
        )}
        <div className="mt-6 flex justify-end gap-2">
          <Btn onClick={() => close(null)}>Cancel</Btn>
          <Btn kind={state.danger ? "danger" : "primary"} disabled={okDisabled} onClick={() => close(text || "ok")}>
            {state.confirmLabel}
          </Btn>
        </div>
      </div>
    </div>
  );
  return { confirm, view };
}

export async function callAction(action: string, payload: Record<string, unknown> = {}) {
  return api<Record<string, unknown>>("/api/admin/action", { json: { action, ...payload } });
}


/** Loads an organiser data set and reloads it whenever the live version changes. */
export function usePart<T>(url: string, version: number) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    let off = false;
    api<T>(url)
      .then((d) => !off && (setData(d), setError(null)))
      .catch((e) => !off && setError((e as Error).message));
    return () => {
      off = true;
    };
  }, [url, version]);
  return { data, error };
}
