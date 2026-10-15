import { createStore } from 'solid-js/store';
import { Button, Input, Section } from '@/ui';
import useStore, { storage } from '@/store';
import RedmineSection from './Redmine';
import { prepareSites } from '@/utils/sites';

function Settings() {
  const [store, { setStore, setLoading, setErrors }] = useStore();
  const [state, setState] = createStore({
    sites: store.sites.map((site) => ({ ...site })),
    timesheetName: store.timesheetName,
  });

  async function onSave() {
    if (store.loading) return;
    setLoading(true);
    setErrors([]);
    setStore('notice', null);
    try {
      const sites = prepareSites(state.sites, store.sites);
      const timesheetName = state.timesheetName.trim() || 'Timesheet';
      // Saving site configuration invalidates the month marker. Time reloads
      // on its next visit, so exclusions and account changes cannot show stale data.
      await storage.set({ sites, timesheetName, timeMonth: null });
      setStore({ sites, timesheetName, timeMonth: null, notice: { kind: 'success', message: 'Settings saved.' } });
    } catch (error) {
      setErrors([error]);
    } finally {
      setLoading(false);
    }
  }

  return (
    <div id="settings">
      <p class="view-description">Settings are stored locally in this browser. Your API keys are only sent to their Redmine server.</p>
      <RedmineSection sites={state.sites} setState={setState} />
      <Section title="Timesheet export">
        <Input
          label="Timesheet filename prefix"
          name="timesheetName"
          type="text"
          value={state.timesheetName}
          placeholder="Timesheet"
          maxLength={120}
          describedBy="timesheet-name-help"
          onInput={(event) => setState('timesheetName', event.currentTarget.value)}
        />
        <p id="timesheet-name-help" class="field-help">For example, Climb IT. Leave blank to use Timesheet. The date range is added automatically; no rebuild required.</p>
      </Section>
      <div class="settings-actions">
        <Button onClick={onSave} disabled={store.loading}>Save settings</Button>
      </div>
    </div>
  );
}

export default Settings;
