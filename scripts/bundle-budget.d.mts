export declare const KB: number;
export declare const INITIAL_BUDGET: number;
export declare const LAZY_BUDGET: number;

interface ManifestChunk {
  file: string;
  src?: string;
  isEntry?: boolean;
  isDynamicEntry?: boolean;
  imports?: string[];
}

export declare function measure(
  manifest: Record<string, ManifestChunk>,
  sizeOf: (file: string) => number,
): { initialSize: number; lazy: { name: string; size: number }[] };

export declare function demoSources(manifest: Record<string, ManifestChunk>): string[];

export interface BundleReportRow {
  chunk: string;
  kind: 'initial' | 'lazy';
  size: number;
  budget: number;
  pass: boolean;
}

export declare function report(result: {
  initialSize: number;
  lazy: { name: string; size: number }[];
}): BundleReportRow[];

export declare function toMarkdown(rows: BundleReportRow[]): string;
