import { createContext, createSignal } from "solid-js";

export const TooltipContext = createContext();

// Every bar segment shares one tooltip element, so its visibility and its pending
// timers live here with an owner token: a new trigger cancels the previous
// trigger's pending hide instead of having it reset the shared element.
export function TooltipProvider(props) {
  const [tooltipContent, setTooltipContent] = createSignal();
  let tooltipEl;
  let owner = null;
  let showTimer;
  let hideTimer;

  function show(element, content, delay = 100) {
    owner = element;
    setTooltipContent(content);
    clearTimeout(showTimer);
    clearTimeout(hideTimer);
    showTimer = setTimeout(() => {
      if (owner !== element || !tooltipEl) return;
      tooltipEl.style.opacity = "1";
      tooltipEl.style.pointerEvents = "auto";
      tooltipEl.style.zIndex = "100";
    }, delay);
  }

  function hide(element, delay = 100) {
    if (owner !== element) return; // another trigger already took the tooltip
    clearTimeout(showTimer);
    clearTimeout(hideTimer);
    hideTimer = setTimeout(() => {
      if (owner !== element || !tooltipEl) return;
      owner = null;
      tooltipEl.style.opacity = "0";
      tooltipEl.style.pointerEvents = "none";
      tooltipEl.style.zIndex = "-1";
      tooltipEl.style.left = "0";
      tooltipEl.style.top = "0";
    }, delay);
  }

  function place(element, clientX, clientY) {
    if (!tooltipEl || !element) return;
    const rect = tooltipEl.getBoundingClientRect();
    const triggerRect = element.getBoundingClientRect();
    const scrollLeft = window.scrollX;
    const scrollTop = window.scrollY;
    let x = clientX - rect.width / 2;
    let y = triggerRect.top - rect.height - 10;
    if (x < scrollLeft + 10) x = scrollLeft + 10;
    if (x + rect.width >= window.innerWidth - 10) x = window.innerWidth - rect.width - 10;
    if (y < scrollTop) y = triggerRect.top + triggerRect.height + 10;
    tooltipEl.style.left = `${x}px`;
    tooltipEl.style.top = `${y}px`;
  }

  return (
    <TooltipContext.Provider value={{
      get tooltipEl() {
        return tooltipEl;
      },
      show,
      hide,
      place,
    }}>
      {props.children}
      <div
        ref={tooltipEl}
        role="tooltip"
        class="tooltip fixed z-[-1] whitespace-normal break-words opacity-0 pointer-events-none"
      >
        {tooltipContent()}
      </div>
    </TooltipContext.Provider>
  );
}
