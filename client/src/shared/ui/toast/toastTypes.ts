import { createContext } from "react";
import type { ToastType, ToastAction } from "./toast";

export interface ToastOptions {
  duration?: number;
  action?: ToastAction;
}

export interface ToastContextValue {
  showToast: (type: ToastType, title: string, message?: string, duration?: number, action?: ToastAction) => void;
  success: (title: string, message?: string, options?: ToastOptions) => void;
  error: (title: string, message?: string, options?: ToastOptions) => void;
  warning: (title: string, message?: string, options?: ToastOptions) => void;
  info: (title: string, message?: string, options?: ToastOptions) => void;
}

export const ToastContext = createContext<ToastContextValue | null>(null);
