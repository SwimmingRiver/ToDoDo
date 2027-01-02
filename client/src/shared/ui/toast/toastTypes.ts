import { createContext } from "react";
import type { ToastType, ToastAction } from "./toast";

export interface ToastOptions {
  duration?: number;
  action?: ToastAction;
}

export interface ToastContextValue {
  /** 토스트를 띄우는 함수는 모두 dismiss에 넘길 id를 돌려준다. */
  showToast: (type: ToastType, title: string, message?: string, duration?: number, action?: ToastAction) => string;
  success: (title: string, message?: string, options?: ToastOptions) => string;
  error: (title: string, message?: string, options?: ToastOptions) => string;
  warning: (title: string, message?: string, options?: ToastOptions) => string;
  info: (title: string, message?: string, options?: ToastOptions) => string;
  /** 시간이 되기 전에 닫는다. 이미 닫힌 id면 아무 일도 없다. */
  dismiss: (id: string) => void;
}

export const ToastContext = createContext<ToastContextValue | null>(null);
