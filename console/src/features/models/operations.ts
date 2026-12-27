import type { DeploymentResource } from '@/lib/api/types';

import { capability, stated, type DeploymentCapabilities } from './catalog';
import type { ModelView } from './types';

/** Operation classes in gateway config (`capabilities.operations`). */
export const OPERATION_CLASSES = [
  'generate',
  'vision',
  'embed',
  'image_generate',
  'transcribe',
  'speech',
  'moderate',
  'rerank',
  'count_tokens',
  'files',
  'batches',
  'realtime',
  'systemone',
  'decide',
  'audio_task',
  'custom',
] as const;

export type OperationClass = (typeof OPERATION_CLASSES)[number];

/** Labels aligned with the playground endpoint picker. */
export const OPERATION_LABEL: Record<OperationClass, string> = {
  generate: 'Chat',
  vision: 'Vision',
  embed: 'Embeddings',
  image_generate: 'Image generation',
  transcribe: 'Speech-to-text',
  speech: 'Text-to-speech',
  moderate: 'Moderation',
  rerank: 'Rerank',
  count_tokens: 'Count tokens',
  files: 'Files',
  batches: 'Batches',
  realtime: 'Realtime',
  systemone: 'System One',
  decide: 'Decisions',
  audio_task: 'Aligned speech-to-text',
  custom: 'Custom',
};

/** Playground endpoint ids → operation classes (kept in sync with `playground/endpoints.ts`). */
export const ENDPOINT_OPERATIONS: Record<string, OperationClass[]> = {
  chat_completions: ['generate'],
  vision: ['vision'],
  responses: ['generate'],
  messages: ['generate'],
  embeddings: ['embed'],
  speech: ['speech'],
  transcriptions: ['transcribe', 'audio_task'],
  rerank: ['rerank'],
  decisions: ['decide', 'systemone'],
  systemone: ['systemone'],
};

const NAME_OPS: [RegExp, OperationClass][] = [
  [/rerank/i, 'rerank'],
  [/embed/i, 'embed'],
  [/whisper|transcrib/i, 'transcribe'],
  [/tts|speech/i, 'speech'],
  [/dall-e|imagen|flux|stable-diffusion|image/i, 'image_generate'],
  [/clef|systemone|jev|decision/i, 'decide'],
];

/** Guesses operation classes from an upstream model id when nothing explicit is configured. */
export function inferOperationsFromUpstream(upstream: string | undefined): OperationClass[] {
  if (!upstream) return ['generate'];
  for (const [re, op] of NAME_OPS) if (re.test(upstream)) return [op];
  return ['generate'];
}

function asOperationList(value: unknown): OperationClass[] {
  if (!Array.isArray(value)) return [];
  return value.filter((o): o is OperationClass => typeof o === 'string' && OPERATION_CLASSES.includes(o as OperationClass));
}

type Caps = DeploymentCapabilities['capabilities'];

/** Effective operations for routing and the playground (any source layer). */
export function effectiveOperations(
  caps: Caps | undefined,
  upstream: string | undefined,
): OperationClass[] {
  if (capability(caps, 'unrestricted') === true) return [...OPERATION_CLASSES];
  const ops = asOperationList(capability(caps, 'operations'));
  const base = ops.length > 0 ? ops : inferOperationsFromUpstream(upstream);
  if (stated(caps, 'vision') === true && !base.includes('vision')) {
    return [...base, 'vision'];
  }
  return base;
}

/** Operations set explicitly on the deployment (not inherited type defaults). */
export function statedOperations(caps: Caps | undefined): OperationClass[] | null {
  const ops = stated(caps, 'operations');
  return Array.isArray(ops) ? asOperationList(ops) : null;
}

/** Union of effective operations across a model's deployment leaves. */
export function viewOperations(
  view: ModelView,
  capabilities: Record<string, DeploymentCapabilities | null>,
  deployments: Map<string, DeploymentResource>,
): OperationClass[] {
  const set = new Set<OperationClass>();
  for (const leaf of view.leaves) {
    const dep = deployments.get(leaf);
    for (const op of effectiveOperations(capabilities[leaf]?.capabilities, dep?.spec.model)) set.add(op);
  }
  return [...set].sort();
}

export function viewSupportsOperation(
  view: ModelView,
  operation: OperationClass,
  capabilities: Record<string, DeploymentCapabilities | null>,
  deployments: Map<string, DeploymentResource>,
): boolean {
  return viewOperations(view, capabilities, deployments).includes(operation);
}

export function viewSupportsEndpoint(
  view: ModelView,
  endpoint: string,
  capabilities: Record<string, DeploymentCapabilities | null>,
  deployments: Map<string, DeploymentResource>,
): boolean {
  const need = ENDPOINT_OPERATIONS[endpoint];
  if (!need) return false;
  const have = viewOperations(view, capabilities, deployments);
  return need.some((op) => have.includes(op));
}

/** Short labels for the models list (playground names, deduped). */
export function operationDisplayLabels(operations: OperationClass[]): string[] {
  const labels = new Set<string>();
  for (const op of operations) labels.add(OPERATION_LABEL[op]);
  return [...labels];
}