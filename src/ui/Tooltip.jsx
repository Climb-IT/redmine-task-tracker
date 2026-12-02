import { useContext, onMount, onCleanup } from "solid-js";
import { TooltipContext } from "@/tooltip";

// Thin wrapper: show/hide/place live in the provider, which owns the single
// shared tooltip element and its timers.
export default function Tooltip({ children, trigger, delay = 100 }) {
  const context = useContext(TooltipContext);
  const element = () => (typeof trigger === "function" ? trigger() : trigger);

  function onShow(event) {
    const rect = element().getBoundingClientRect();
    // Place before showing: an unpositioned fixed tooltip renders at (0, 0).
    context.place(element(), event?.clientX || rect.left + rect.width / 2, event?.clientY || rect.top);
    context.show(element(), children, delay);
  }

  function onHide() {
    context.hide(element(), delay);
  }

  function onMove(event) {
    context.place(element(), event.clientX, event.clientY);
  }

  function onFocus() {
    const rect = element().getBoundingClientRect();
    context.show(element(), children, delay);
    context.place(element(), rect.left + rect.width / 2, rect.top);
  }

  function onKeyDown(event) {
    if (event.key === "Escape") onHide();
  }

  onMount(() => {
    element().addEventListener("mouseenter", onShow);
    element().addEventListener("mouseleave", onHide);
    element().addEventListener("mousemove", onMove);
    element().addEventListener("focus", onFocus);
    element().addEventListener("blur", onHide);
    element().addEventListener("keydown", onKeyDown);
  });

  onCleanup(() => {
    element().removeEventListener("mouseenter", onShow);
    element().removeEventListener("mouseleave", onHide);
    element().removeEventListener("mousemove", onMove);
    element().removeEventListener("focus", onFocus);
    element().removeEventListener("blur", onHide);
    element().removeEventListener("keydown", onKeyDown);
    context.hide(element(), 0);
  });

  return trigger;
}
