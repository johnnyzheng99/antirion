'use client';

import { ChipToggle } from '@/components/ui/form';

import { OPERATION_CLASSES, OPERATION_LABEL, type OperationClass } from '../operations';

/** Clearer on the deployment drawer than the short list labels. */
const DEPLOYMENT_OPERATION_LABEL: Record<OperationClass, string> = {
  ...OPERATION_LABEL,
  vision: 'Vision (image input)',
  audio_task: 'Aligned speech-to-text',
};

/** Toggle buttons for deployment `capabilities.operations` (multi-select). */
export function DeploymentOperationPickers({
  value,
  onChange,
}: {
  value: OperationClass[];
  onChange: (next: OperationClass[]) => void;
}) {
  const toggle = (op: OperationClass, on: boolean) => {
    if (on) onChange([...new Set([...value, op])]);
    else onChange(value.filter((x) => x !== op));
  };

  return (
    <div className="flex flex-wrap gap-2" role="group" aria-label="Endpoints served">
      {OPERATION_CLASSES.map((op) => (
        <ChipToggle key={op} pressed={value.includes(op)} onChange={(on) => toggle(op, on)}>
          {DEPLOYMENT_OPERATION_LABEL[op]}
        </ChipToggle>
      ))}
    </div>
  );
}