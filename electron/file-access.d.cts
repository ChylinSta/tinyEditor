export function createFileAccess(options: { userRoot: string }): {
  grantDocument(filePath: string): string;
  grantPending(filePath: string): string | null;
  grantRecent(filePath: string): string;
  canOpen(filePath: string): boolean;
  assertReadable(filePath: string, kind?: "document" | "image" | "include" | "app"): Promise<string>;
  assertWritable(filePath: string): Promise<string>;
  assertAssetTarget(
    docPath: string | null,
    mode: string,
  ): Promise<{ baseDir: string; folder: string; untitled: boolean }>;
  assertImagePath(filePath: string): void;
  documents: Set<string>;
};
