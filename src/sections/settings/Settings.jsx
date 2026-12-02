import { createStore } from 'solid-js/store';
import { For } from 'solid-js/web';
import { Button, Input, Section } from '@/ui';
import useStore, { storage } from '@/store';
import RedmineSection from './Redmine';
import { incompleteSites, prepareSites } from '@/utils/sites';
import {
  CSV_DELIMITERS, EXPORT_FORMAT_LABELS, EXPORT_FORMATS, sanitizeCsvDelimiter, sanitizeExportFormats,
} from '@/utils/formats';
import { sanitizeDailyTarget } from '@/utils/timeTotals';

function Settings() {
  const [store, { setStore, setLoading, setErrors }] = useStore();
  const [state, setState] = createStore({
    sites: store.sites.map((site) => ({ ...site })),
    timesheetName: store.timesheetName,
    exportFormats: sanitizeExportFormats(store.exportFormats),
    csvDelimiter: sanitizeCsvDelimiter(store.csvDelimiter),
    dailyTarget: String(sanitizeDailyTarget(store.dailyTarget)),
  });

  function toggleFormat(format) {
    setState('exportFormats', { ...state.exportFormats, [format]: !state.exportFormats[format] });
  }

  async function onSave() {
    if (store.loading) return;
    const exportFormats = sanitizeExportFormats(state.exportFormats);
    const csvDelimiter = sanitizeCsvDelimiter(state.csvDelimiter);
    const dailyTarget = sanitizeDailyTarget(state.dailyTarget);
    if (!EXPORT_FORMATS.some((format) => exportFormats[format])) {
      // Only store.errors gets error styling, a role="alert", and priority over
      // any existing notice, so report the refusal there.
      setStore('notice', null);
      setErrors([new Error('Choose at least one export format: CSV or PDF.')]);
      return;
    }
    setLoading(true);
    setErrors([]);
    setStore('notice', null);
    try {
      const sites = prepareSites(state.sites, store.sites);
      const timesheetName = state.timesheetName.trim() || 'Timesheet';
      const skipped = incompleteSites(state.sites);
      // Saving site configuration invalidates the month marker. Time reloads
      // on its next visit, so exclusions and account changes cannot show stale data.
      await storage.set({ sites, timesheetName, exportFormats, csvDelimiter, dailyTarget, timeMonth: null });
      // Sync the draft with what was actually stored, so normalized URLs and the
      // default filename show up instead of the raw text that was typed.
      // Keep the rows that were skipped: deleting what the user just typed while
      // telling them a key is missing would lose their work.
      setState('sites', [...sites.map((site) => ({ ...site })), ...skipped.map((site) => ({ ...site }))]);
      setState('timesheetName', timesheetName);
      setState('dailyTarget', String(dailyTarget));
      setStore({
        sites,
        timesheetName,
        exportFormats,
        csvDelimiter,
        dailyTarget,
        timeMonth: null,
        notice: skipped.length
          ? {
            kind: 'warning',
            message: `Settings saved. ${skipped.length} incomplete ${skipped.length === 1 ? 'site was' : 'sites were'} skipped: a URL and API key are required.`,
          }
          : { kind: 'success', message: 'Settings saved.' },
      });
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
        <fieldset class="format-field">
          <legend>Export formats</legend>
          <For each={EXPORT_FORMATS}>
            {(format) => (
              <label class="format-option">
                <input
                  type="checkbox"
                  name={`export-format-${format}`}
                  checked={state.exportFormats[format]}
                  onChange={() => toggleFormat(format)}
                />
                <span>{EXPORT_FORMAT_LABELS[format]}</span>
              </label>
            )}
          </For>
        </fieldset>
        <p class="field-help">Choose at least one. CSV keeps the exact Unicode values; PDF folds diacritics to ASCII and wraps long text. The Comments, Payment Performed Class, Invoiced, and Billable columns are omitted from both.</p>
        <fieldset class="format-field">
          <legend>CSV delimiter</legend>
          <For each={CSV_DELIMITERS}>
            {(option) => (
              <label class="format-option">
                <input
                  type="radio"
                  name="csvDelimiter"
                  value={option.value}
                  checked={state.csvDelimiter === option.value}
                  onChange={() => setState('csvDelimiter', option.value)}
                />
                <span>{option.label} ({option.value})</span>
              </label>
            )}
          </For>
        </fieldset>
        <p class="field-help">Use semicolons when Excel is set to a locale where the comma is the decimal separator, otherwise the columns arrive in one cell.</p>
      </Section>
      <Section title="Working days">
        <Input
          label="Daily target (hours)"
          name="dailyTarget"
          type="number"
          min={0}
          max={24}
          step={0.5}
          value={state.dailyTarget}
          describedBy="daily-target-help"
          onInput={(event) => setState('dailyTarget', event.currentTarget.value)}
        />
        <p id="daily-target-help" class="field-help">Past weekdays below this target are highlighted in Time, and each week shows the hours still missing. Use 0 to turn the reminder off.</p>
      </Section>
      <div class="settings-actions">
        <Button onClick={onSave} disabled={store.loading}>Save settings</Button>
      </div>
    </div>
  );
}

export default Settings;
