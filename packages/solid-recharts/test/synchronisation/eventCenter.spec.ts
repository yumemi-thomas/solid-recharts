import { describe, it, expect, vi } from "vitest";
import { syncEventCenter, TOOLTIP_SYNC_EVENT } from "../../src/synchronisation/syncRegistry";
import type { TooltipSyncState } from "../../src/state/tooltipSlice";
import { expectLastCalledWith } from "../helper/expectLastCalledWith";

describe("eventCenter", () => {
  it("should send and receive events", () => {
    const spy = vi.fn();
    syncEventCenter.on(TOOLTIP_SYNC_EVENT, spy);
    expect(spy).toHaveBeenCalledTimes(0);
    const symbol = Symbol("my-emitter");
    const payload = (): TooltipSyncState => ({
      active: true,
      coordinate: { x: 1, y: 2 },
      dataKey: "key",
      index: "9",
      label: "foo",
      sourceViewBox: {
        height: 100,
        width: 100,
        x: 0,
        y: 0,
      },
      graphicalItemId: undefined,
    });
    syncEventCenter.emit(TOOLTIP_SYNC_EVENT, "my-sync-id", payload(), symbol);
    expect(spy).toHaveBeenCalledTimes(1);
    expectLastCalledWith(spy, "my-sync-id", payload(), symbol);
    syncEventCenter.off(TOOLTIP_SYNC_EVENT, spy);
  });
});
