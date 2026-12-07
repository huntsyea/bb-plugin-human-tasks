// @vitest-environment jsdom
// The navigation badge: it keeps the last good count when a summary request
// fails, and a count that arrived over realtime is never overwritten by a
// slower request that was already in flight.
import { afterEach, describe, expect, it } from "vitest";
import { act, cleanup, render, screen, waitFor } from "@testing-library/react";
import { renderSlot } from "@get-bb/plugin-sdk/testing/app";
import type { PluginRpcTestHandlers } from "@get-bb/plugin-sdk/testing/app";
import type { rpcContract } from "../server";
import { NavIcon, useTaskBadge } from "../ui/alerts";

type Summary = { open: number; blocking: number };
type SummaryHandler = Pick<PluginRpcTestHandlers<typeof rpcContract>, "todos_summary">;

/** Renders the badge hook's value as "count/tone/label", or "none". */
function Probe() {
  const badge = useTaskBadge();
  return <span data-testid="badge">{badge ? `${badge.count}/${badge.tone}/${badge.label}` : "none"}</span>;
}

function mount(summary: () => Promise<Summary>) {
  const rpc: SummaryHandler = { todos_summary: summary };
  return renderSlot<Record<string, never>, typeof rpcContract>({ component: Probe }, {}, { rpc: rpc as PluginRpcTestHandlers<typeof rpcContract> });
}

const settle = () => act(async () => void (await new Promise((resolve) => setTimeout(resolve, 350))));
const badgeText = () => screen.getByTestId("badge").textContent;

afterEach(cleanup);

describe("the navigation badge", () => {
  it("keeps the last good count when a summary request fails", async () => {
    let attempts = 0;
    const slot = mount(() => {
      attempts += 1;
      return attempts === 1 ? Promise.resolve({ open: 2, blocking: 0 }) : Promise.reject(new Error("offline"));
    });
    await waitFor(() => expect(badgeText()).toBe("2/neutral/2 human tasks"));

    // A change signal that carries no counts makes the badge refetch, and that request fails.
    await slot.behavior.emitRealtime("todos-changed", {});
    await settle();
    expect(attempts).toBe(2);
    expect(badgeText()).toBe("2/neutral/2 human tasks");
  });

  it("ignores a summary request that a newer realtime count superseded", async () => {
    let answer: ((summary: Summary) => void) | null = null;
    const slot = mount(() => new Promise<Summary>((resolve) => (answer = resolve)));
    await waitFor(() => expect(answer).not.toBeNull());
    expect(badgeText()).toBe("none"); // still loading

    // The count arrives over realtime while that first request is still in flight.
    await slot.behavior.emitRealtime("todos-changed", { open: 1, blocking: 1 });
    expect(badgeText()).toBe("1/critical/1 human task, 1 blocking");

    await act(async () => {
      answer!({ open: 5, blocking: 0 });
      await new Promise((resolve) => setTimeout(resolve, 0));
    });
    expect(badgeText()).toBe("1/critical/1 human task, 1 blocking");
  });

  it("sizes the nav icon with the caller's class, not a fixed inline size", () => {
    const { container } = render(<NavIcon className="size-4" />);
    const svg = container.querySelector("svg")!;
    expect(svg.getAttribute("class")).toBe("size-4");
    expect(svg.getAttribute("style")).toBeNull();
  });
});
