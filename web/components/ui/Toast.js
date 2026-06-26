"use client";
import { createContext, useContext, useState, useCallback, useRef } from "react";

const ToastCtx = createContext({ push: () => {} });
export const useToast = () => useContext(ToastCtx);

// Lightweight toast system. push(message, { sub, tone, duration }).
export function ToastProvider({ children }) {
  const [toasts, setToasts] = useState([]);
  const seq = useRef(0);
  const push = useCallback((message, opts = {}) => {
    const id = ++seq.current;
    setToasts((t) => [...t, { id, message, ...opts }]);
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), opts.duration || 3200);
  }, []);
  return (
    <ToastCtx.Provider value={{ push }}>
      {children}
      <div className="toast-wrap" aria-live="polite" aria-atomic="false">
        {toasts.map((t) => (
          <div key={t.id} className={`toast ${t.tone || ""}`} role="status">
            <div>
              <div className="t-msg">{t.message}</div>
              {t.sub && <div className="t-sub">{t.sub}</div>}
            </div>
          </div>
        ))}
      </div>
    </ToastCtx.Provider>
  );
}
