import { Show, createEffect, createUniqueId, onCleanup } from "solid-js";
import { Portal } from "solid-js/web";

const FOCUSABLE = 'button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])';

// A real dialog: labelled, modal to assistive tech, closable with Escape, focus
// trapped while open and restored to the trigger afterwards.
export default function Modal(props) {
  let content;
  let previousFocus;
  const labelId = createUniqueId();

  // Only the inner content is unmounted when the dialog closes, so focus has to
  // be restored here rather than in onCleanup.
  const focusable = () => (content ? [...content.querySelectorAll(FOCUSABLE)]
    .filter((element) => !element.disabled && element.offsetParent !== null) : []);

  createEffect(() => {
    if (props.open) {
      previousFocus = document.activeElement;
      queueMicrotask(() => {
        const target = focusable()[0] || content;
        target?.focus?.();
      });
    } else if (previousFocus) {
      previousFocus.focus?.();
      previousFocus = null;
    }
  });

  onCleanup(() => previousFocus?.focus?.());

  function close() {
    props.onClose?.();
  }

  function onKeyDown(event) {
    if (event.key === "Escape") {
      event.stopPropagation();
      close();
      return;
    }
    if (event.key !== "Tab" || !content) return;
    const items = focusable();
    if (!items.length) return;
    const first = items[0];
    const last = items[items.length - 1];
    // The dialog container itself holds focus after clicking non-interactive padding.
    const atStart = document.activeElement === first
      || document.activeElement === content
      || !content.contains(document.activeElement);
    if (event.shiftKey && atStart) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault();
      first.focus();
    }
  }

  return (
    <Show when={props.open}>
      <Portal mount={document.querySelector("#root")}>
        <div
          class="modal"
          style={{
            "--modal-width": props.width || "800px",
            "--modal-height": props.height || "400px",
          }}
          onKeyDown={onKeyDown}
        >
          <div class="overlay" onClick={close} />
          <div
            class="modal-content"
            role="dialog"
            aria-modal="true"
            aria-labelledby={labelId}
            tabindex="-1"
            ref={content}
          >
            <div class="modal-header" id={labelId}>{props.header}</div>
            <div class="modal-body">{props.children}</div>
            <div class="modal-actions">{props.actions}</div>
          </div>
        </div>
      </Portal>
    </Show>
  );
}
