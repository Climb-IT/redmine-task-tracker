// Reusable browser regression check. Supply a Playwright Page; no live Redmine
// access, real credentials, or additional project dependencies are required.
// Example: await checkBrowserUX(page, 'http://127.0.0.1:5173').
export default async function checkBrowserUX(page, baseURL = 'http://127.0.0.1:5173') {
  const context = await page.context().browser().newContext({ viewport: { width: 380, height: 820 } });
  const check = await context.newPage();
  const errors = [];
  const requests = [];
  const assert = (condition, message) => { if (!condition) throw new Error(message); };
  check.on('pageerror', (error) => errors.push(error.message));

  await check.addInitScript(() => {
    const RealDate = Date;
    globalThis.Date = class extends RealDate {
      constructor(...args) { super(...(args.length ? args : ['2026-10-15T12:00:00Z'])); }
      static now() { return new RealDate('2026-10-15T12:00:00Z').getTime(); }
    };
    // Seed only once, so reload tests exercise real settings persistence.
    if (localStorage.getItem('fixtureReady')) return;
    localStorage.setItem('fixtureReady', 'true');
    const issue = (assigned) => ({ id: 2, assigned_to: { id: assigned }, subject: 'Current assignment', tracker: { name: 'Task' }, priority: { name: 'Normal' }, status: { name: 'Open' }, done_ratio: 50 });
    localStorage.setItem('sites', JSON.stringify([
      { title: 'First site', url: 'https://first.example.test', apiKey: 'fixture', user: { id: 11 }, issues: [issue(11), { ...issue(999), id: 99 }], timeEntries: {} },
      { title: 'Second site', url: 'https://second.example.test', apiKey: 'fixture', color: '#bda2ff', user: { id: 22 }, issues: [issue(22)], timeEntries: {} },
    ]));
  });

  let gate = null;
  let missingIssue = false;
  async function mockRedmine(route) {
    const raw = route.request().url();
    const target = raw.includes('url=') ? decodeURIComponent(raw.split('url=')[1]) : raw;
    requests.push(target);
    if (gate) await gate.promise;
    const first = target.includes('first.example.test');
    const id = first ? 11 : 22;
    const from = target.match(/[?&]from=([^&]+)/)?.[1];
    const month = from?.slice(0, 7);
    let json;
    if (target.includes('/my/account.json')) {
      json = { user: { id, firstname: first ? 'First' : 'Second', lastname: 'User', login: 'fixture' } };
    } else if (target.includes('/time_entries.json')) {
      if (month === '2026-07') { await route.fulfill({ status: 403, json: { error: 'Forbidden' } }); return; }
      const entries = month === '2026-06' ? [] : [{
        id: first ? 1 : 2, spent_on: from, issue: { id: 2 }, project: { id: 1, name: 'Example' },
        hours: month === '2026-09' ? (first ? 7.5 : 2.5) : (first ? 3 : 1),
        activity: { name: 'Development' }, comments: 'Fixture', custom_fields: [{ name: 'Billable', value: 0 }],
      }];
      json = { total_count: entries.length, time_entries: entries };
    } else {
      const issues = missingIssue && target.includes('issue_id=') && first ? [] : [{ id: 2, assigned_to: { id }, subject: 'Current assignment', tracker: { name: 'Task' }, priority: { name: 'Normal' }, status: { name: 'Open' }, done_ratio: 50 }];
      json = { total_count: issues.length, issues };
    }
    await route.fulfill({ json });
  }
  await check.route('**/__vite_dev_proxy__**', mockRedmine);
  await check.route('https://*.example.test/**', mockRedmine);

  async function chooseMonth(value, heading) {
    const input = check.getByLabel('Time month', { exact: true });
    await input.fill(value);
    await input.press('Tab');
    await check.getByRole('heading', { name: heading, exact: true }).waitFor();
    assert(await input.isEnabled(), 'Month must re-enable when loading completes');
  }
  async function assertNoOverflow() {
    const overflow = await check.evaluate(() => document.documentElement.scrollWidth > innerWidth);
    assert(!overflow, 'Horizontal overflow in the side panel');
  }
  async function dismiss() {
    const button = check.getByRole('button', { name: 'Dismiss notification' });
    if (await button.count()) await button.click();
  }

  try {
    await check.goto(baseURL);
    await check.locator('#issues .section').first().waitFor();
    assert(await check.locator('input[type=month]').count() === 0, 'Issues must not show a month filter');
    assert(await check.getByRole('button', { name: 'Export timesheet' }).count() === 0, 'Export must be scoped to Time');
    assert(await check.locator('#issues a').count() === 2, 'Cached group/other-user assignments must be excluded');
    const borders = await check.locator('#issues .section').evaluateAll((sections) => sections.map((section) => {
      const style = getComputedStyle(section);
      return { width: style.borderTopWidth, style: style.borderTopStyle, color: style.borderTopColor };
    }));
    assert(borders.every((border) => border.width === '1px' && border.style === 'solid'), 'All sites need a visible border');
    assert(borders[0].color !== 'rgba(0, 0, 0, 0)' && borders[0].color !== borders[1].color, 'Default and configured border colors must be applied');
    assert(borders[1].color === 'rgb(189, 162, 255)', 'Configured site color was lost');
    await assertNoOverflow();

    // Hold requests to measure the layout while refreshing, not just afterwards.
    const before = await check.locator('.tab-content').boundingBox();
    gate = {};
    gate.promise = new Promise((resolve) => { gate.release = resolve; });
    await check.getByRole('button', { name: 'Refresh data', exact: true }).click();
    await check.waitForFunction(() => document.querySelector('[aria-label="Refresh data"]').disabled);
    const during = await check.locator('.tab-content').boundingBox();
    const release = gate.release; gate = null; release();
    await check.locator('.notification').getByRole('status').filter({ hasText: 'Redmine data refreshed.' }).waitFor();
    const after = await check.locator('.tab-content').boundingBox();
    assert(before.y === during.y && during.y === after.y, 'Refresh feedback shifted the content');
    await dismiss();

    await check.getByRole('tab', { name: 'Settings', exact: true }).click();
    await check.getByLabel('Timesheet filename prefix').fill('Climb IT');
    await check.getByRole('button', { name: 'Save settings', exact: true }).click();
    await check.waitForFunction(() => JSON.parse(localStorage.getItem('timesheetName')) === 'Climb IT');
    await dismiss();
    await check.reload();
    await check.getByRole('tab', { name: 'Settings', exact: true }).click();
    assert(await check.getByLabel('Timesheet filename prefix').inputValue() === 'Climb IT', 'Prefix must persist across reload without rebuild');

    await check.getByRole('tab', { name: 'Time', exact: true }).click();
    await check.getByRole('heading', { name: 'Spent time · 4h', exact: true }).waitFor();
    assert(await check.locator('.weeks-list-item').count() === 3, 'Current month must stop at the current workweek');
    const weekdays = await check.locator('.day-title').allTextContents();
    assert(!weekdays.includes('Sat') && !weekdays.includes('Sun'), 'Weekend rows must stay hidden');
    assert(await check.locator('.days-list-item').count() === 12, 'Current month must show October 1–16 weekdays only');

    const todayRow = check.locator('.days-list-item[aria-current="date"]');
    assert(await todayRow.count() === 1, 'Exactly one current-day row must be highlighted');
    assert(await todayRow.locator('.day-title').innerText() === 'Thu', 'Highlight must follow today, not the last displayed weekday');
    assert(await todayRow.evaluate((row) => getComputedStyle(row).backgroundColor) !== 'rgba(0, 0, 0, 0)', 'Today must have a visible background highlight');

    // Verify all trigger handlers without relying on OS-native popup timing.
    // The left/text edge must work, not just the calendar indicator.
    await check.getByLabel('Time month').evaluate((input) => {
      window.pickerCalls = 0;
      input.showPicker = () => { window.pickerCalls++; };
    });
    await check.getByLabel('Time month').click({ position: { x: 10, y: 18 } });
    assert(await check.evaluate(() => window.pickerCalls) === 1, 'Clicking the whole month field must invoke the picker');
    await check.getByLabel('Time month').press('Enter');
    await check.getByLabel('Time month').press(' ');
    const pickerCalls = await check.evaluate(() => window.pickerCalls);
    assert(pickerCalls === 3, `Picker must also open with Enter and Space (observed ${pickerCalls} calls)`);

    await chooseMonth('2026-09', 'Spent time · 10h');
    assert(await check.locator('.days-list-item[aria-current="date"]').count() === 0, 'Other months must not highlight the same day number');
    assert(await check.locator('.weeks-list-item').count() === 5, 'Other months must show all workweeks');
    assert(await check.locator('.days-list-item').count() === 22, 'September must show all 22 weekdays');
    assert(requests.some((url) => url.includes('from=2026-09-01&to=2026-09-30')), 'Chart must request the exact selected month');
    const sectionBefore = await check.locator('#time .section').boundingBox();
    missingIssue = true;
    const pending = check.waitForEvent('download');
    await check.getByRole('button', { name: 'Export timesheet', exact: true }).click();
    const download = await pending;
    await check.locator('.notification').getByRole('status').filter({ hasText: 'Exported 2 entries (10h).' }).waitFor();
    const sectionAfter = await check.locator('#time .section').boundingBox();
    assert(download.suggestedFilename() === 'Climb IT (2026-09-01 - 2026-09-30).csv', 'Export must use the saved prefix and selected month');
    assert(await check.locator('.notification-warning').count() === 1, 'Unavailable issues need a persistent warning');
    assert(sectionBefore.y === sectionAfter.y && sectionBefore.height === sectionAfter.height, 'Export feedback shifted the chart');
    assert(await check.locator('.notification').evaluate((el) => getComputedStyle(el).position) === 'fixed', 'Notification must be outside document flow');
    await dismiss();

    // Input editing must still work when showPicker is absent or denied.
    await check.getByLabel('Time month').evaluate((input) => { input.showPicker = undefined; });
    await chooseMonth('2026-06', 'Spent time · 0h');
    await check.getByRole('button', { name: 'Export timesheet', exact: true }).click();
    await check.getByRole('alert').filter({ hasText: 'No time entries found' }).waitFor();
    await dismiss();
    await check.getByLabel('Time month').fill('2026-07');
    await check.getByLabel('Time month').press('Tab');
    await check.getByRole('alert').filter({ hasText: '403' }).waitFor();
    await check.waitForFunction(() => !document.querySelector('[aria-label="Time month"]').disabled);
    assert(await check.getByRole('heading', { name: 'Spent time · —', exact: true }).count() === 1, 'Failed month must not display stale totals');
    assert(requests.filter((url) => url.includes('/time_entries.json') && url.includes('from=2026-07')).length === 2, 'Failed month must not auto-retry forever');
    await dismiss();

    await check.getByRole('tab', { name: 'Issues', exact: true }).click();
    assert(await check.locator('#issues a').count() === 2, 'Month navigation must not change current assignments');
    await check.setViewportSize({ width: 320, height: 740 });
    await assertNoOverflow();
    await check.getByRole('tab', { name: 'Time', exact: true }).click();
    await check.getByRole('alert').filter({ hasText: '403' }).waitFor();
    await assertNoOverflow();
    await check.getByRole('tab', { name: 'Settings', exact: true }).click();
    await assertNoOverflow();
    assert(errors.length === 0, `Unhandled browser errors: ${errors.join('; ')}`);
    return { verdict: 'PASS', widths: [380, 320], currentWorkweeks: 3, historicalWeekdays: 22, prefix: 'Climb IT', borders, noLayoutShift: true, errors };
  } finally {
    if (gate) gate.release();
    await context.close();
  }
}
