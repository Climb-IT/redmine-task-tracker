import { For, Show } from 'solid-js';
import useStore from '@/store';

// Fixed-position feedback never changes the content's height or scroll position.
export default function Notification() {
  const [store, { setStore, setErrors }] = useStore();
  const dismiss = () => { setErrors([]); setStore('notice', null); };

  return (
    <Show when={store.errors.length || store.notice}>
      <aside
        class="notification"
        classList={{ 'notification-error': !!store.errors.length, 'notification-warning': store.notice?.kind === 'warning' }}
        aria-label="Notification"
      >
        <div role={store.errors.length ? 'alert' : 'status'} class="notification-message">
          <For each={store.errors}>{(error) => <p>{error.message || String(error)}</p>}</For>
          <Show when={!store.errors.length && store.notice}>
            <p>{store.notice?.message}</p>
          </Show>
        </div>
        <button class="notification-close" aria-label="Dismiss notification" onClick={dismiss}>×</button>
      </aside>
    </Show>
  );
}
