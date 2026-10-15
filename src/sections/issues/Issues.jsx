import { For } from 'solid-js/web';
import Section from '@/ui/Section';
import useStore from '@/store';
import { directlyAssignedIssues } from '@/api/issues';

function getTrackerName(name) {
  return name.toLowerCase().replace(' ', '-');
}

function Issues() {
  const [store] = useStore();

  return (
    <div id="issues">
      <p class="view-description">Current issues assigned directly to you, not to your groups.</p>
      <For each={store.sites} fallback={<p class="empty-state">Add a Redmine site in Settings, then refresh to load your assignments.</p>}>
        {(site) => (
          <Section
            title={site.title || site.url}
            color={site.color}
          >
            <div class="issues-list grid grid-cols-[auto_1fr] gap-x-2 gap-y-3 items-start">
              <For each={directlyAssignedIssues(site.issues, site.user?.id)} fallback={<p class="text-sm text-slate-400 col-span-2">{site.user?.id ? "No directly assigned issues." : "Refresh to load your assignments."}</p>}>
                {(issue) => (
                  <>
                    <a
                      href={`${site.url}/issues/${issue.id}`}
                      class={`issue-link inline-block text-center w-full ${getTrackerName(
                        issue.tracker.name
                      )}`}
                      target="_blank"
                      rel="noreferrer"
                    >
                      #{issue.id}
                    </a>
                    <div class="issue-details min-w-0">
                      <p class="text-base/5 truncate mb-1">{issue.subject}</p>
                      <div class="text-xs flex items-center space-x-2">
                        <div class="relative w-[60px] h-4 bg-slate-600">
                          <div
                            class="h-full bg-sky-600"
                            style={{ width: `${issue.done_ratio}%` }}
                          />
                          <span class="absolute top-1/2 left-1/2 transform -translate-x-1/2 -translate-y-1/2 text-xs">
                            {issue.done_ratio}%
                          </span>
                        </div>
                        <p>{issue.priority.name}</p>
                        <p>{issue.status.name}</p>
                      </div>
                    </div>
                  </>
                )}
              </For>
            </div>
          </Section>
        )}
      </For>
    </div>
  );
}

export default Issues;
