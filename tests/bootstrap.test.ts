import { describe, expect, it } from "vitest";
import { claimDesktopHost, type DesktopHost } from "../src/host";

describe("desktop bootstrap", () => {
  it("hands the desktop bridge out only once", () => {
    let claimed = false;
    const bridge = { isDesktop: true } as DesktopHost;
    const bootstrap = () => {
      if (claimed) return null;
      claimed = true;
      return bridge;
    };

    expect(claimDesktopHost(bootstrap)).toBe(bridge);
    expect(bootstrap()).toBeNull();
    expect(claimDesktopHost(bootstrap).isDesktop).toBe(false);
  });
});
