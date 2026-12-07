// App-wide alerts: the navigation badge's count, plus a toast (or a system
// notification while bb is in the background) when a task arrives.
import { useCallback, useEffect, useRef, useState } from "react";
import type { ExperimentalBadge } from "@get-bb/plugin-sdk/app";
import { useBbNavigate, useRealtime, useRpc, useSettings } from "@get-bb/plugin-sdk/app";
import { toast } from "sonner";
import type { rpcContract, TaskCreatedSignal, TaskEventSignal, TodosChangedSignal } from "../server";
import { useDebounced } from "./use-tasks";

const HAND_PATHS = [
  "M18 11V6a2 2 0 0 0-2-2a2 2 0 0 0-2 2",
  "M14 10V4a2 2 0 0 0-2-2a2 2 0 0 0-2 2v2",
  "M10 10.5V6a2 2 0 0 0-2-2a2 2 0 0 0-2 2v8",
  "M18 8a2 2 0 1 1 4 0v6a8 8 0 0 1-8 8h-2c-2.8 0-4.5-.86-5.99-2.34l-3.6-3.6a2 2 0 0 1 2.83-2.82L7 15",
];

/** The navigation icon: a raised hand. The count is the nav badge below. */
export function NavIcon({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden="true">
      {HAND_PATHS.map((d) => (
        <path key={d} d={d} />
      ))}
    </svg>
  );
}

/** The panel's navigation badge: how many tasks are open, and whether any blocks an agent. */
export function useTaskBadge(): ExperimentalBadge | null {
  const rpc = useRpc<typeof rpcContract>();
  const [counts, setCounts] = useState<{ open: number; blocking: number } | null>(null);
  // Every summary request takes a number, and a count that arrives over realtime
  // bumps it too, so a slower request can't overwrite a fresher count.
  const latestRequest = useRef(0);
  const refresh = useCallback(() => {
    const request = ++latestRequest.current;
    rpc.call("todos_summary").then(
      (summary) => {
        if (request !== latestRequest.current) return;
        setCounts({ open: summary.open, blocking: summary.blocking });
      },
      // A failed refresh keeps the last good count instead of clearing the badge.
      () => undefined,
    );
  }, [rpc]);
  useEffect(() => {
    refresh();
  }, [refresh]);
  // The change signal carries the counts; fetch only when it doesn't (older servers).
  const refreshLater = useDebounced(refresh);
  useRealtime("todos-changed", (payload: unknown) => {
    const signal = payload as Partial<TodosChangedSignal> | null;
    if (typeof signal?.open === "number" && typeof signal.blocking === "number") {
      latestRequest.current += 1;
      setCounts({ open: signal.open, blocking: signal.blocking });
    } else refreshLater();
  });
  if (counts === null || counts.open === 0) return null;
  return {
    count: counts.open,
    tone: counts.blocking > 0 ? "critical" : "neutral",
    label: `${counts.open} human ${counts.open === 1 ? "task" : "tasks"}${counts.blocking > 0 ? `, ${counts.blocking} blocking` : ""}`,
  };
}

/** Mounted once per window: announces new tasks and their events. */
export function AlertsController() {
  const navigate = useBbNavigate();
  const { values } = useSettings();
  const systemNotifications = values?.systemNotifications !== false;

  useRealtime("task-created", (payload: unknown) => {
    const task = payload as TaskCreatedSignal;
    if (typeof task?.id !== "string") return;
    const open = () => navigate.toPluginPanel("tasks", { subPath: task.id });
    const heading = task.blocking ? "An agent is blocked on you" : "New task for you";
    const description = task.from ? `${task.title} · from ${task.from}` : task.title;
    const NotificationApi = typeof window === "undefined" ? undefined : window.Notification;
    if (document.hidden && systemNotifications && NotificationApi?.permission === "granted") {
      const notification = new NotificationApi(heading, { body: description, tag: `human-task-${task.id}` });
      notification.onclick = () => {
        window.focus();
        open();
        notification.close();
      };
      return;
    }
    toast(heading, { description, duration: task.blocking ? 15_000 : 8_000, action: { label: "Open", onClick: open } });
  });

  useRealtime("task-event", (payload: unknown) => {
    const event = payload as TaskEventSignal;
    if (typeof event?.id !== "string") return;
    const open = () => navigate.toPluginPanel("tasks", { subPath: event.id });
    const copy: Record<TaskEventSignal["event"], string> = {
      due: "A snoozed task is back",
      reopened: "An agent sent a task back to you",
      answered: "The agent answered your question",
      completed_by_agent: "The agent finished a task you handed back",
      handback_cancelled: "You deleted the hand-off message, so the task is yours again",
    };
    const description = event.detail ? `${event.title} · ${event.detail}` : event.title;
    toast(copy[event.event], { description, duration: 10_000, action: { label: "Open", onClick: open } });
  });

  return null;
}
