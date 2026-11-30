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
