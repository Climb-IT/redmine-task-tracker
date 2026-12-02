import { For, Show, createEffect, createMemo, createSignal } from 'solid-js';
import Section from '@/ui/Section';
import { Input } from '@/ui';
import useStore, { storage } from '@/store';
import { directlyAssignedIssues, fetchIssuesByIds } from '@/api/issues';
import { toLocaleDateString } from '@/utils/datetime';
import { recentKey, recentRows } from '@/utils/recent';
import { foldForSearch } from '@/utils/text';

function getTrackerName(name) {
  return String(name ?? '').toLowerCase().replace(' ', '-');
}

// One subject lookup per site per session: reopening the panel must not refetch.
const subjectRequests = new Map();

function RecentRow(props) {
  return (
    <li class="recent-row">
      <a
        href={`${props.site.url}/issues/${props.issue.id}`}
        class="issue-link inline-block text-center"
        target="_blank"
        rel="noreferrer"
      >
        #{props.issue.id}
      </a>
      <div class="min-w-0">
        <p class="recent-subject">
          {props.issue.subject || (props.issue.missing ? 'Issue details unavailable' : 'Loading subject…')}
        </p>
        <p class="recent-meta">
          {[props.issue.project, props.issue.lastUsed ? `last ${toLocaleDateString(props.issue.lastUsed)}` : '']
            .filter(Boolean)
            .join(' · ')}
        </p>
      </div>
    </li>
  );
}

function Issues() {
  const [store, { setStore }] = useStore();
  const [query, setQuery] = createSignal('');

  const matches = (issue) => {
    const needle = foldForSearch(query()).trim();
    if (!needle) return true;
    // Redmine returns project as an object on assigned issues; recent rows keep a name.
    const project = typeof issue.project === 'string' ? issue.project : issue.project?.name;
    return foldForSearch(`#${issue.id} ${issue.id} ${issue.subject ?? ''} ${project ?? ''} ${issue.tracker?.name ?? ''}`)
      .includes(needle);
  };

  const recentFor = (site) => recentRows(store.recentIssues[recentKey(site.url, site.user?.id)], {
    excludeIds: new Set(directlyAssignedIssues(site.issues, site.user?.id).map((issue) => Number(issue.id))),
    query: query(),
    fold: foldForSearch,
  });

  function loadSubjects(site, userId, ids) {
    const key = recentKey(site.url, userId);
    if (subjectRequests.has(key)) return;
    const request = fetchIssuesByIds(site, ids)
      .then((issues) => {
        const subjects = new Map(issues.map((issue) => [Number(issue.id), issue.subject]));
        const wanted = new Set(ids.map(Number));
        const rows = (store.recentIssues[key] || []).map((item) => {
          if (!wanted.has(Number(item.id))) return item;
          const subject = subjects.get(Number(item.id));
          // Remember that the issue is gone so it is not requested on every open.
          return subject ? { ...item, subject } : { ...item, missing: true };
        });
        const recentIssues = { ...store.recentIssues, [key]: rows };
        void storage.set({ recentIssues });
        setStore('recentIssues', recentIssues);
      })
      .catch(() => {
        // Leave the subject empty; a later open retries.
      })
      .finally(() => subjectRequests.delete(key));
    subjectRequests.set(key, request);
  }

  // Resolve subjects for remembered tickets that have none yet.
  createEffect(() => {
    if (!store.initialized || store.loading) return;
    for (const site of store.sites) {
      const rows = store.recentIssues[recentKey(site.url, site.user?.id)] || [];
      const ids = rows.filter((item) => !item.subject && !item.missing).map((item) => item.id);
      if (ids.length) loadSubjects(site, site.user?.id, ids);
    }
  });

  const recentCount = createMemo(() => store.sites.reduce((sum, site) => sum + recentFor(site).length, 0));
  const assignedCount = createMemo(() => store.sites.reduce(
    (sum, site) => sum + directlyAssignedIssues(site.issues, site.user?.id).filter((issue) => matches(issue)).length,
    0,
  ));

  return (
    <div id="issues">
      <p class="view-description">Current issues assigned directly to you, not to your groups. Recently logged tickets stay reachable even when nobody assigns them.</p>
      <div class="issues-search">
        <Input
          label="Search issues"
          name="issueQuery"
          type="search"
          value={query()}
          placeholder="#1234, subject, project"
          onInput={(event) => setQuery(event.currentTarget.value)}
        />
      </div>
      <Show when={query() && recentCount() === 0 && assignedCount() === 0}>
        <p class="view-description">No issue matches “{query()}”.</p>
      </Show>
      <For each={store.sites} fallback={<p class="empty-state">Add a Redmine site in Settings, then refresh to load your assignments.</p>}>
        {(site) => {
          const assigned = createMemo(() => directlyAssignedIssues(site.issues, site.user?.id).filter((issue) => matches(issue)));
          const recent = createMemo(() => recentFor(site));
          return (
            <Section title={site.title || site.url} color={site.color}>
              <Show when={recent().length || query()}>
                <p class="issues-group-heading">Assigned to you</p>
              </Show>
              <div class="issues-list grid grid-cols-[auto_1fr] gap-x-2 gap-y-3 items-start">
                <For
                  each={assigned()}
                  fallback={
                    <p class="text-sm text-slate-400 col-span-2">
                      {!site.user?.id ? 'Refresh to load your assignments.' : query() ? 'No assigned issue matches.' : 'No directly assigned issues.'}
                    </p>
                  }
                >
                  {(issue) => (
                    <>
                      <a
                        href={`${site.url}/issues/${issue.id}`}
                        class={`issue-link inline-block text-center w-full ${getTrackerName(issue.tracker?.name)}`}
                        target="_blank"
                        rel="noreferrer"
                      >
                        #{issue.id}
                      </a>
                      <div class="issue-details min-w-0">
                        <p class="text-base/5 truncate mb-1">{issue.subject}</p>
                        <div class="text-xs flex items-center space-x-2">
                          <div class="relative w-[60px] h-4 bg-slate-600">
                            <div class="h-full bg-sky-600" style={{ width: `${issue.done_ratio ?? 0}%` }} />
                            <span class="absolute top-1/2 left-1/2 transform -translate-x-1/2 -translate-y-1/2 text-xs">
                              {issue.done_ratio ?? 0}%
                            </span>
                          </div>
                          <p>{issue.priority?.name}</p>
                          <p>{issue.status?.name}</p>
                        </div>
                      </div>
                    </>
                  )}
                </For>
              </div>
              <Show when={recent().length}>
                <div class="recent-block">
                  <p class="issues-group-heading recent-heading">Also logged this month</p>
                  <p class="recent-hint">Tickets you logged time on that are not assigned to you.</p>
                  <ul class="recent-list">
                    <For each={recent()}>{(issue) => <RecentRow site={site} issue={issue} />}</For>
                  </ul>
                </div>
              </Show>
            </Section>
          );
        }}
      </For>
    </div>
  );
}

export default Issues;
