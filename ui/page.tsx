// The Human tasks page: what is waiting on you, as a List grouped by urgency,
// then by project, or a Board by status, with filters by project, bot, and kind. `/tasks/example`
// renders made-up tasks.
import { useRef, useState } from "react";
import type { ReactNode } from "react";
import { useBbNavigate } from "@get-bb/plugin-sdk/app";
import type { TaskKind, TodoView } from "../server";
import { KINDS } from "@/lib/model";
import { Button } from "@/components/ui/button";
import { Icon } from "@/components/ui/icon";
import { KIND_META, byProject, isFinished, isSnoozed } from "@/lib/tasks";
import { cn } from "@/lib/utils";
import { Badge, EmptyState } from "./bits";
import { Board } from "./board";
import { ActiveFilters, FilterMenu } from "./filter-sheet";
import type { FilterGroup } from "./filter-sheet";
import { PreviewContext, previewData } from "./preview";
import { TaskCard } from "./task-card";
import { useTasks } from "./use-tasks";
import { Segmented } from "./segmented";
import { SummaryCards, useJumpFocus } from "./summary";
import type { Jump, JumpTarget } from "./summary";
import { useViewMode } from "./view-mode";

const ALL = "__all__";
const NONE = "__none__";
export const EXAMPLE_PATH = "example";

type Tab = "todo" | "finished";

function Group({
  title,
  hint,
  tasks,
  focusId,
  collapsible,
  danger,
  jumpId,
}: {
  title: string;
  hint?: string;
  tasks: TodoView[];
  focusId: string | null;
  collapsible?: boolean;
  /** Marks the heading of work that is stopping an agent. */
  danger?: boolean;
  /** Which top card jumps here. */
  jumpId?: JumpTarget;
}) {
  const [open, setOpen] = useState(!collapsible || tasks.some((task) => task.id === focusId));
  if (tasks.length === 0) return null;
  const projects = byProject(tasks);
  const named = projects.length > 1;
  return (
    <section className="space-y-2">
      <h2 data-jump={jumpId} tabIndex={jumpId ? -1 : undefined} className="flex min-w-0 scroll-mt-4 items-center gap-2 px-1 text-sm font-medium text-foreground focus:outline-none">
        {danger ? <span aria-hidden="true" className="size-1.5 shrink-0 rounded-full bg-destructive" /> : null}
        {collapsible ? (
          <button type="button" className="-ml-1 flex items-center gap-1 rounded-md px-1 hover:bg-state-hover max-md:min-h-11" onClick={() => setOpen((value) => !value)} aria-expanded={open}>
            <Icon name="ChevronRight" className={cn("size-3.5 text-subtle-foreground transition-transform", open && "rotate-90")} />
            {title}
          </button>
        ) : (
          title
        )}
        <span className="font-normal tabular-nums text-subtle-foreground">{tasks.length}</span>
        {hint ? <span className="hidden truncate text-xs font-normal text-subtle-foreground sm:inline">{hint}</span> : null}
      </h2>
      {open ? (
        // One project needs no headings. The markup is the same either way, so a card keeps its
        // half-typed note when another project's last task leaves.
        <div className="divide-y divide-border-hairline rounded-lg border border-border bg-card">
          {projects.map((entry) => (
            <div key={entry.id ?? NONE} className="first:rounded-t-[inherit] last:rounded-b-[inherit]">
              {named ? (
                <h3 className="flex min-w-0 items-center gap-2 rounded-t-[inherit] border-b border-border-hairline bg-surface-recessed px-3 py-1.5 text-xs font-medium text-muted-foreground">
                  <span className="truncate">{entry.name}</span>
                  <span className="font-normal tabular-nums text-subtle-foreground">{entry.tasks.length}</span>
                </h3>
              ) : null}
              <ul className={cn("divide-y divide-border-hairline rounded-b-[inherit]", !named && "rounded-t-[inherit]")}>
                {entry.tasks.map((task) => (
                  <TaskCard key={task.id} task={task} focused={task.id === focusId} underProject={named} />
                ))}
              </ul>
            </div>
          ))}
        </div>
      ) : null}
    </section>
  );
}

function Onboarding() {
  const navigate = useBbNavigate();
  const examples: { kind: TaskKind; text: string }[] = [
    { kind: "access", text: "Create an API key or invite the bot to a repo" },
    { kind: "setup", text: "Add a DNS record or verify a domain" },
    { kind: "review", text: "Test a build on your phone and report back" },
    { kind: "payment", text: "Renew a domain or approve a purchase" },
  ];
  return (
    <EmptyState icon="human-tasks/hand" title="Nothing is waiting on you">
      <p>When an agent needs something only you can do, it lands here with steps. Check it off and the agent picks up where it stopped.</p>
      <ul className="mt-4 grid gap-2 text-left sm:grid-cols-2">
        {examples.map((example) => (
          <li key={example.kind} className="flex items-center gap-2 rounded-lg bg-muted/50 px-2.5 py-2 text-xs">
            <Icon name={KIND_META[example.kind].icon} className="size-3.5 shrink-0" />
            {example.text}
          </li>
        ))}
      </ul>
      <Button size="sm" variant="outline" className="mt-4" onClick={() => navigate.toPluginPanel("tasks", { subPath: EXAMPLE_PATH })}>
        See an example
      </Button>
    </EmptyState>
  );
}

function TasksView({
  tasks,
  stats,
  bots,
  error,
  focusId,
  preview,
}: ReturnType<typeof useTasks> & { focusId: string | null; preview: boolean }) {
  const navigate = useBbNavigate();
  const [tab, setTab] = useState<Tab>("todo");
  const [view, setView] = useViewMode();
  const [project, setProject] = useState(ALL);
  const [bot, setBot] = useState(ALL);
  const [kind, setKind] = useState(ALL);
  const [jump, setJump] = useState<Jump | null>(null);
  const page = useRef<HTMLDivElement>(null);

  const all = tasks ?? [];
  const count = (match: (task: TodoView) => boolean) => all.filter((task) => !isFinished(task) && match(task)).length;
  const projectItems = [...new Map(all.flatMap((task) => (task.project ? [[task.project.id, task.project.name] as const] : []))).entries()]
    .map(([id, name]) => ({ id, name, count: count((task) => task.project?.id === id) }))
    .sort((a, b) => a.name.localeCompare(b.name));
  const botItems = bots.map((entry) => ({ id: entry.id, name: entry.name, count: count((task) => task.bot?.id === entry.id) })).sort((a, b) => b.count - a.count || a.name.localeCompare(b.name));
  const kindItems = KINDS.map((id) => ({ id, name: KIND_META[id].label, count: count((task) => task.kind === id) }));
  const filterGroups: FilterGroup[] = [
    { label: "Project", value: project, all: ALL, onChange: setProject, items: projectItems },
    ...(botItems.length > 0
      ? [{ label: "Bot", value: bot, all: ALL, onChange: setBot, items: [...botItems, { id: NONE, name: "No bot", count: count((task) => task.bot === null) }] }]
      : []),
    { label: "Kind", value: kind, all: ALL, onChange: setKind, items: kindItems },
  ];

  const filtered = all.filter(
    (task) =>
      (project === ALL || (task.project?.id ?? NONE) === project) &&
      (bot === ALL || (task.bot?.id ?? NONE) === bot) &&
      (kind === ALL || task.kind === kind),
  );
  const open = filtered.filter((task) => !isFinished(task));
  const active = open.filter((task) => !isSnoozed(task));
  const finished = filtered.filter(isFinished);
  const filtersActive = project !== ALL || bot !== ALL || kind !== ALL;

  // A deep link to a finished task opens the Finished tab.
  const focusTask = focusId ? all.find((task) => task.id === focusId) : undefined;
  const effectiveTab: Tab = focusTask && isFinished(focusTask) && tab === "todo" ? "finished" : tab;

  // The top cards count what their jump lands on: the List's first two groups, and the tasks that are done.
  const blockedTasks = active.filter((task) => task.blocking && !task.handedBack);
  const waitingTasks = active.filter((task) => !task.blocking && !task.handedBack);
  const counts: Record<JumpTarget, number> = { blocked: blockedTasks.length, waiting: waitingTasks.length, done: filtered.filter((task) => task.status === "done").length };
  const jumpTo = (target: JumpTarget) => {
    if (view === "list") {
      setTab(target === "done" ? "finished" : "todo");
      if (focusId && !preview) navigate.toPluginPanel("tasks", { replace: true });
    }
    setJump((last) => ({ target, n: (last?.n ?? 0) + 1 }));
  };
  useJumpFocus(page, view === "list" ? jump : null, listJumpKey, effectiveTab);

  let body: ReactNode;
  if (tasks === null) {
    body = <div className="h-40 animate-pulse rounded-lg bg-muted/40" aria-label="Loading" />;
  } else if (all.length === 0) {
    body = <Onboarding />;
  } else if (view === "board") {
    body = <Board tasks={filtered} focusId={focusId} jump={jump} />;
  } else if (effectiveTab === "todo") {
    body =
      open.length === 0 ? (
        <EmptyState icon="Check" title={filtersActive ? "Nothing matches these filters" : "All caught up"}>
          {filtersActive ? "Clear a filter to see more." : "New tasks from agents will show up here."}
        </EmptyState>
      ) : (
        <div className="space-y-6">
          <Group title="Blocking an agent" hint="its work is stopped until you do these" tasks={blockedTasks} focusId={focusId} danger jumpId="blocked" />
          <Group title="Waiting on you" tasks={waitingTasks} focusId={focusId} jumpId="waiting" />
          <Group title="The agent is on it" hint="you let the agent do these" tasks={active.filter((task) => task.handedBack)} focusId={focusId} />
          <Group title="Snoozed" hint="they come back with a reminder" tasks={open.filter(isSnoozed)} focusId={focusId} collapsible />
        </div>
      );
  } else {
    body = finished.length === 0 ? <EmptyState icon="human-tasks/inbox" title="Nothing finished yet" /> : <Group title="Finished" tasks={finished} focusId={focusId} jumpId="done" />;
  }

  return (
    <PreviewContext.Provider value={preview}>
      <div className="h-full min-h-0 flex-1 overflow-y-auto">
        <div ref={page} className={cn("mx-auto box-border w-full max-w-4xl space-y-4 p-4 md:px-6 md:py-5", view === "board" && "md:max-w-6xl")}>
          {preview ? (
            <div className="flex items-center gap-2 text-xs">
              <Badge icon="human-tasks/eye" title="Made-up tasks. Nothing here is saved.">
                Example
              </Badge>
              <button type="button" className="text-muted-foreground underline-offset-2 hover:text-foreground hover:underline max-md:min-h-11" onClick={() => navigate.toPluginPanel("tasks")}>
                Back to your tasks
              </button>
            </div>
          ) : null}

          {all.length > 0 ? <SummaryCards counts={counts} onJump={jumpTo} /> : null}

          {all.length > 0 ? (
            <div className="flex items-center gap-2">
              {view === "list" ? (
                <Segmented
                  label="Show"
                  value={effectiveTab}
                  onChange={(value) => {
                    setTab(value);
                    if (focusId && !preview) navigate.toPluginPanel("tasks", { replace: true });
                  }}
                  options={[
                    { value: "todo", label: "To do", count: stats?.open ? stats.open : undefined },
                    { value: "finished", label: "Finished" },
                  ]}
                />
              ) : null}
              <div className="flex min-w-0 flex-1 items-center gap-1.5 overflow-hidden">
                <ActiveFilters groups={filterGroups} />
              </div>
              <FilterMenu
                groups={filterGroups}
                onClear={() => {
                  setProject(ALL);
                  setBot(ALL);
                  setKind(ALL);
                }}
              />
              <Segmented
                look="toggle"
                label="View"
                value={view}
                onChange={setView}
                options={[
                  { value: "list", label: "List", icon: "human-tasks/list" },
                  { value: "board", label: "Board", icon: "human-tasks/board" },
                ]}
              />
            </div>
          ) : null}

          {error === null ? null : (
            <p role="alert" className="text-sm text-destructive-text">
              {error}
            </p>
          )}

          {body}
        </div>
      </div>
    </PreviewContext.Provider>
  );
}

/** The List marks its groups with the top cards' own names. */
const listJumpKey = (target: JumpTarget) => target;

export function TasksPage({ subPath }: { subPath: string }) {
  const live = useTasks();
  const segment = subPath.split("/")[0] || null;
  if (segment === EXAMPLE_PATH) {
    const example = previewData();
    return <TasksView tasks={example.todos} stats={example.stats} bots={example.bots} error={null} focusId={null} preview />;
  }
  return <TasksView {...live} focusId={segment} preview={false} />;
}
