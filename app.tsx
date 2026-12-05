// bb-plugin-human-tasks — frontend entry. Registers the Human tasks page, the
// nav icon and its badge, the alerts overlay, the home screen section, the
// thread banner, and the in-thread form for blocking tasks.
import { definePluginApp, experimental_lazy } from "@get-bb/plugin-sdk/app";
import { AlertsController, NavIcon, useTaskBadge } from "./ui/alerts";
import { HomepageSection } from "./ui/homepage";
import { TaskForm } from "./ui/task-form";
import { ThreadBanner } from "./ui/thread-banner";

// The page (List, Board, filters, cards) is the biggest surface and is never on
// screen at startup, so its code loads in its own chunk.
const TasksPage = experimental_lazy(() => import("./ui/page").then((module) => ({ default: module.TasksPage })));

export default definePluginApp((app) => {
  // The nav icon is the one icon registered with bb; its count is the panel badge.
  app.experimental_icons.register({ name: "human-tasks/nav", component: NavIcon });
  app.slots.experimental_appOverlay({ id: "alerts", component: AlertsController });
  app.slots.navPanel({
    id: "human-tasks",
    title: "Human tasks",
    icon: "human-tasks/nav",
    path: "tasks",
    component: TasksPage,
    experimental_useBadge: useTaskBadge,
  });
  app.slots.homepageSection({ id: "waiting", title: "Waiting on you", component: HomepageSection });
  app.slots.pendingInteraction({ id: "task", component: TaskForm });
  app.composer.customize({
    id: "waiting-banner",
    scopes: ["thread"],
    banners: [{ id: "waiting", chrome: "bare", component: ThreadBanner }],
  });
});
