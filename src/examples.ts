import meta from './data/examples.json';
import type { WalkData } from './core/types';

export type ExampleMeta = (typeof meta)[number];
export const EXAMPLES: ExampleMeta[] = meta;

// London is bundled with the page so the preview on the home screen needs no request.
// The other three are separate small files that load on demand.
const eager = import.meta.glob<WalkData>('./data/examples/london.json', { eager: true, import: 'default' });
const lazy = import.meta.glob<WalkData>(['./data/examples/*.json', '!./data/examples/london.json'], { import: 'default' });

export function exampleNow(id: string): WalkData | null {
  return eager[`./data/examples/${id}.json`] ?? null;
}

export async function loadExample(id: string): Promise<WalkData | null> {
  const now = exampleNow(id);
  if (now) return now;
  const load = lazy[`./data/examples/${id}.json`];
  return load ? load() : null;
}
