// The few Node APIs the stylesheet tests use (src/styles/sheets.ts, notchSheets.test.ts): they read every stylesheet
// from disk and rewrite the generated notch fallbacks. Declared here rather than pulling in all of @types/node, so the
// app's own code still can't reach for Node.
declare module 'node:fs' {
  interface Entry {
    name: string;
    isDirectory(): boolean;
  }
  export function readdirSync(path: string, options: { withFileTypes: true }): Entry[];
  export function readFileSync(path: string, encoding: 'utf8'): string;
  export function writeFileSync(path: string, data: string): void;
}

declare module 'node:path' {
  export function join(...parts: string[]): string;
  export function relative(from: string, to: string): string;
  export function resolve(...parts: string[]): string;
}

declare const process: { cwd(): string; env: Record<string, string | undefined> };
