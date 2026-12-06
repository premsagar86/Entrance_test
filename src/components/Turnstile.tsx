"use client";

import { useEffect, useRef } from "react";

declare global {
  interface Window {
    turnstile?: {
      render: (
        el: HTMLElement,
        opts: {
          sitekey: string;
          callback: (t: string) => void;
          "expired-callback": () => void;
          "error-callback"?: () => void;
          "timeout-callback"?: () => void;
        },
      ) => string;
      reset: (id?: string) => void;
      remove: (id?: string) => void;
    };
  }
}

const SITE_KEY = process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY?.trim() || "";

/** Resolves the active Turnstile site key from server-passed props or compile-time env. */
export function resolveTurnstileSiteKey(siteKey?: string): string {
  return (siteKey ?? "").trim() || SITE_KEY;
}

/**
 * Renders the Cloudflare Turnstile widget.
 * Note: browsers without Private Access Tokens normally show a 401 on Cloudflare's internal `/pat/`
 * probe before Turnstile completes its standard verification.
 */
export function Turnstile({
  siteKey,
  onToken,
  resetKey,
}: {
  siteKey?: string;
  onToken: (token: string) => void;
  resetKey: number;
}) {
  const effectiveSiteKey = resolveTurnstileSiteKey(siteKey);
  const ref = useRef<HTMLDivElement>(null);
  const widgetId = useRef<string>();
  const tokenCb = useRef(onToken);

  useEffect(() => {
    tokenCb.current = onToken;
  }, [onToken]);

  useEffect(() => {
    if (!effectiveSiteKey || !ref.current) return;
    const el = ref.current;
    let cancelled = false;

    const clearToken = () => tokenCb.current("");

    const mount = () => {
      if (cancelled || !window.turnstile || widgetId.current) return;
      widgetId.current = window.turnstile.render(el, {
        sitekey: effectiveSiteKey,
        callback: (t) => tokenCb.current(t),
        "expired-callback": clearToken,
        "error-callback": clearToken,
        "timeout-callback": clearToken,
      });
    };

    const existing = document.getElementById("cf-turnstile-script") as HTMLScriptElement | null;
    if (window.turnstile) {
      mount();
    } else if (!existing) {
      const s = document.createElement("script");
      s.id = "cf-turnstile-script";
      s.src = "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";
      s.async = true;
      s.addEventListener("load", mount);
      document.head.appendChild(s);
    } else {
      existing.addEventListener("load", mount);
    }

    // Fallback poll in case the script finished loading right before the listener attached.
    const poll = window.setInterval(() => {
      if (window.turnstile) {
        window.clearInterval(poll);
        mount();
      }
    }, 150);

    return () => {
      cancelled = true;
      window.clearInterval(poll);
      document.getElementById("cf-turnstile-script")?.removeEventListener("load", mount);
      if (widgetId.current) {
        try {
          window.turnstile?.remove(widgetId.current);
        } catch {}
        widgetId.current = undefined;
      }
      tokenCb.current("");
    };
  }, [effectiveSiteKey]);

  useEffect(() => {
    if (resetKey > 0 && widgetId.current) {
      window.turnstile?.reset(widgetId.current);
      tokenCb.current("");
    }
  }, [resetKey]);

  if (!effectiveSiteKey) return null;
  return <div ref={ref} className="my-2" />;
}

export const turnstileEnabled = Boolean(SITE_KEY);
