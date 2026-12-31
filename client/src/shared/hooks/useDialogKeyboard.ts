import { useEffect, useRef, type RefObject } from "react";

const FOCUSABLE =
  'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

/** 겹쳐 열린 창 중 맨 위인지. 창은 열릴 때 body 끝에 붙으므로(portal) DOM의 마지막 것이 맨 위다. */
const isTopmost = (dialog: HTMLElement) =>
  Array.from(document.querySelectorAll('[aria-modal="true"]')).at(-1) === dialog;

/**
 * 창(aria-modal="true")의 키보드 동작: 열리면 포커스를 창으로 옮기고, Tab은 창 안에서만
 * 돌고, Esc로 닫고, 닫히면 열기 전 자리로 포커스를 돌려준다.
 *
 * 창에 tabIndex={-1}이 필요하다. 첫 입력 칸이 아니라 창 자체에 포커스를 두는 이유는
 * 폰에서 열자마자 키보드가 올라오지 않게 하기 위해서다.
 *
 * keydown을 창이 아니라 document에서 듣는 이유: 위에 겹친 창이 닫히면 포커스가 body로
 * 빠질 수 있는데, 그때도 Esc와 Tab이 동작해야 한다.
 */
const useDialogKeyboard = (ref: RefObject<HTMLElement | null>, isOpen: boolean, onEscape: () => void) => {
  const onEscapeRef = useRef(onEscape);
  useEffect(() => {
    onEscapeRef.current = onEscape;
  });

  useEffect(() => {
    const dialog = ref.current;
    if (!isOpen || !dialog) return;
    const previous = document.activeElement;
    dialog.focus({ preventScroll: true });

    const handleKeyDown = (e: KeyboardEvent) => {
      // 한글 조합을 취소하는 Esc나, 창 안의 메뉴가 이미 처리한 키는 건드리지 않는다.
      // Safari는 조합이 끝난 뒤에 keydown을 보내 isComposing이 false라, keyCode 229로 구분한다.
      if (e.isComposing || e.keyCode === 229 || e.defaultPrevented || !isTopmost(dialog)) return;

      if (e.key === "Escape") {
        // 이 키로 창이 닫히면 아래 창이 맨 위가 된다. 같은 키로 아래 창까지 닫히지 않게 표시한다.
        e.preventDefault();
        onEscapeRef.current();
        return;
      }
      if (e.key !== "Tab") return;

      const items = Array.from(dialog.querySelectorAll<HTMLElement>(FOCUSABLE));
      const first = items[0];
      const last = items.at(-1);
      if (!first || !last) return;
      const active = document.activeElement;
      const outside = !dialog.contains(active);
      if (e.shiftKey ? outside || active === first || active === dialog : outside || active === last) {
        e.preventDefault();
        (e.shiftKey ? last : first).focus();
      }
    };

    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("keydown", handleKeyDown);
      if (previous instanceof HTMLElement && previous.isConnected) previous.focus({ preventScroll: true });
    };
  }, [ref, isOpen]);
};

export default useDialogKeyboard;
