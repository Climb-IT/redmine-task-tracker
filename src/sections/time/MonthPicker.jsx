import { For, Show, createEffect, createMemo, createSignal, onCleanup } from 'solid-js';
import { MONTHS, monthKey, monthLabel, parseMonth } from '@/utils/months';

// A dark, keyboard-driven month picker. The native <input type="month"> popup
// cannot be styled and clashes with the panel.
export default function MonthPicker(props) {
  const [open, setOpen] = createSignal(false);
  const [year, setYear] = createSignal(parseMonth(props.value).year);
  let wrapper;
  let trigger;
  const buttons = new Map();

  const selected = createMemo(() => parseMonth(props.value));
  const today = createMemo(() => {
    const now = new Date();
    return { year: now.getFullYear(), month: now.getMonth() + 1 };
  });
  const isFutureMonth = (month) => year() > today().year || (year() === today().year && month > today().month);

  function close({ restoreFocus = true } = {}) {
    if (!open()) return;
    setOpen(false);
    if (restoreFocus) trigger?.focus();
  }

  function openPicker() {
    if (props.disabled) return;
    setYear(selected().year);
    setOpen(true);
  }

  function pick(month) {
    if (isFutureMonth(month)) return;
    props.onChange(monthKey(year(), month));
    close();
  }

  function onDocumentPointerDown(event) {
    if (open() && !wrapper?.contains(event.target)) close({ restoreFocus: false });
  }

  function moveFocus(month, delta) {
    const index = month - 1 + delta;
    let nextYear = year();
    let nextMonth = index;
    if (index < 0) {
      nextYear -= 1;
      nextMonth = 12;
    } else if (index > 11) {
      nextYear += 1;
      nextMonth = 1;
    }
    if (nextYear > today().year) return;
    setYear(nextYear);
    queueMicrotask(() => buttons.get(nextMonth)?.focus());
  }

  createEffect(() => {
    if (!open()) return;
    document.addEventListener('mousedown', onDocumentPointerDown);
    queueMicrotask(() => buttons.get(selected().month)?.focus());
    onCleanup(() => document.removeEventListener('mousedown', onDocumentPointerDown));
  });

  return (
    <div class="month-picker" ref={wrapper}>
      <button
        ref={trigger}
        type="button"
        class="month-trigger"
        aria-haspopup="dialog"
        aria-expanded={open()}
        aria-label={`Choose month, currently ${monthLabel(props.value)}`}
        disabled={props.disabled}
        onClick={() => (open() ? close() : openPicker())}
        onKeyDown={(event) => {
          if (['Enter', ' ', 'ArrowDown'].includes(event.key)) {
            event.preventDefault();
            openPicker();
          }
          if (event.key === 'Escape') close();
        }}
      >
        <span>{monthLabel(props.value)}</span>
        <span class="month-caret" aria-hidden="true">▾</span>
      </button>
      <Show when={open()}>
        <div
          class="month-popover"
          role="dialog"
          aria-label="Choose month"
          onFocusOut={(event) => {
            if (!event.currentTarget.contains(event.relatedTarget)) close({ restoreFocus: false });
          }}
        >
          <div class="month-popover-head">
            <button
              type="button"
              class="month-step"
              aria-label="Previous year"
              onClick={() => setYear(year() - 1)}
            >‹</button>
            <span aria-live="polite">{year()}</span>
            <button
              type="button"
              class="month-step"
              aria-label="Next year"
              disabled={year() >= today().year}
              onClick={() => setYear(year() + 1)}
            >›</button>
          </div>
          <div class="month-grid" role="grid">
            <For each={MONTHS}>
              {(name, index) => {
                const month = () => index() + 1;
                return (
                  <button
                    type="button"
                    class="month-cell"
                    ref={(element) => buttons.set(month(), element)}
                    role="gridcell"
                    tabindex={month() === selected().month ? 0 : -1}
                    aria-pressed={year() === selected().year && month() === selected().month}
                    aria-current={
                      year() === today().year && month() === today().month ? 'date' : undefined
                    }
                    disabled={isFutureMonth(month())}
                    onClick={() => pick(month())}
                    onKeyDown={(event) => {
                      const keys = {
                        ArrowLeft: -1, ArrowRight: 1, ArrowUp: -4, ArrowDown: 4,
                      };
                      if (keys[event.key] != null) {
                        event.preventDefault();
                        moveFocus(month(), keys[event.key]);
                      } else if (event.key === 'Home' || event.key === 'End') {
                        event.preventDefault();
                        moveFocus(month(), event.key === 'Home' ? 1 - month() : 12 - month());
                      } else if (event.key === 'PageUp' || event.key === 'PageDown') {
                        event.preventDefault();
                        setYear(Math.max(1000, year() + (event.key === 'PageUp' ? -1 : 1)));
                      } else if (event.key === 'Enter' || event.key === ' ') {
                        event.preventDefault();
                        pick(month());
                      } else if (event.key === 'Escape') {
                        event.preventDefault();
                        close();
                      }
                    }}
                  >
                    {name}
                  </button>
                );
              }}
            </For>
          </div>
          <button
            type="button"
            class="month-this"
            onClick={() => pick(today().month)}
            disabled={year() !== today().year}
          >
            This month
          </button>
        </div>
      </Show>
    </div>
  );
}
