import { describe, expect, it } from "vitest";
import { isAppEntryUrl, saveDialogFilters } from "../electron/app-shell.cjs";

describe("app shell", () => {
  it("allows only the production entry page", () => {
    expect(isAppEntryUrl("tinyeditor://app/index.html")).toBe(true);
    expect(isAppEntryUrl("tinyeditor://app/")).toBe(true);
    expect(isAppEntryUrl("tinyeditor://app/assets/index-CwNz-R1I.js")).toBe(false);
    expect(isAppEntryUrl("tinyeditor://app/../../etc/passwd")).toBe(false);
    expect(isAppEntryUrl("tinyeditor://evil/index.html")).toBe(false);
    expect(isAppEntryUrl("file:///tmp/page.html")).toBe(false);
  });

  it("allows only the dev entry page", () => {
    expect(isAppEntryUrl("http://127.0.0.1:5173/", true)).toBe(true);
    expect(isAppEntryUrl("http://127.0.0.1:5173/index.html", true)).toBe(true);
    expect(isAppEntryUrl("http://127.0.0.1:5173/src/main.ts", true)).toBe(false);
  });

  it("puts the matching save filter first", () => {
    expect(saveDialogFilters("note.html")[0]?.name).toBe("HTML");
    expect(saveDialogFilters("note.md")[0]?.name).toBe("Markdown");
  });
});
