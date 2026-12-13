'use client';

import { useRef, useState } from 'react';

import { Badge } from '@/components/ui/badge';
import { IconButton } from '@/components/ui/button';
import { MultiSelect } from '@/components/ui/form';
import { Popover } from '@/components/ui/overlay';
import { Tooltip } from '@/components/ui/tooltip';
import { notify } from '@/stores/ui';

import { useModelLabelOptions } from '../hooks';
import { patchModelSpec } from '../store';

const LABEL_RE = /^[a-z0-9][a-z0-9._:-]{0,63}$/;

const LISTING_HELP =
  'Listed in /v1/models means apps see this model when they call GET /v1/models. Hidden models still work when a client names them directly.';

/** Toggle whether apps see this model on GET /v1/models, with a short help hint. */
export function ModelListingToggle({
  model,
  listed,
  canEdit,
}: {
  model: string;
  listed: boolean;
  canEdit: boolean;
}) {
  const [busy, setBusy] = useState(false);
  const toggle = async () => {
    if (!canEdit || busy) return;
    const next = listed ? 'internal' : 'public';
    setBusy(true);
    try {
      await patchModelSpec(model, { visibility: next });
      notify(
        'success',
        next === 'public' ? 'Listed in /v1/models' : 'Hidden from /v1/models',
        model,
      );
    } catch {
      notify('error', 'Could not update listing', model);
    } finally {
      setBusy(false);
    }
  };
  return (
    <span className="inline-flex items-center gap-0">
      <IconButton
        icon={listed ? 'list' : 'eyeOff'}
        label={listed ? 'Listed in /v1/models — click to hide' : 'Hidden from /v1/models — click to list'}
        disabled={!canEdit || busy}
        noTooltip
        className={listed ? 'text-accent' : undefined}
        onClick={() => void toggle()}
      />
      <Tooltip content={LISTING_HELP} side="bottom">
        <IconButton icon="help" label="About listing in /v1/models" size={14} className="h-6 w-6" />
      </Tooltip>
    </span>
  );
}

/** Opens the same label multi-select as Edit model, anchored on the current labels. */
export function ModelLabelsPopover({
  model,
  labels,
  canEdit,
}: {
  model: string;
  labels: string[];
  canEdit: boolean;
}) {
  const anchor = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const labelOptions = useModelLabelOptions({ name: model, labels });
  const save = async (next: string[]) => {
    if (!canEdit || busy) return;
    const bad = next.find((l) => !LABEL_RE.test(l));
    if (bad) {
      notify('error', 'Invalid label', `“${bad}” must be lowercase letters, digits, . _ : -`);
      return;
    }
    const key = (a: string[]) => [...a].sort().join('\0');
    if (key(next) === key(labels)) return;
    setBusy(true);
    try {
      await patchModelSpec(model, { labels: next });
      notify('success', 'Labels updated', model);
    } catch {
      notify('error', 'Could not update labels', model);
    } finally {
      setBusy(false);
    }
  };
  return (
    <>
      <button
        ref={anchor}
        type="button"
        disabled={!canEdit}
        onClick={() => canEdit && setOpen((v) => !v)}
        className="inline-flex max-w-full flex-wrap items-center gap-1 rounded-control border border-transparent px-0.5 py-0 text-left transition-colors hover:border-line hover:bg-hover disabled:cursor-default disabled:opacity-60"
        aria-label={labels.length > 0 ? 'Edit labels' : 'Add labels'}
        aria-expanded={open}
      >
        {labels.length > 0 ? (
          labels.map((l) => (
            <Badge key={l} className="pointer-events-none">
              {l}
            </Badge>
          ))
        ) : (
          <span className="text-muted">Labels</span>
        )}
      </button>
      <Popover
        open={open}
        onClose={() => setOpen(false)}
        anchor={anchor}
        label="Model labels"
        align="left"
        className="w-[min(100vw-2rem,22rem)] p-3"
      >
        <p className="mb-2 text-caption text-muted">e.g. chat, vision — every label you pick must be on the model.</p>
        <MultiSelect
          mono
          creatable
          noun="label"
          placeholder="Add labels"
          disabled={busy}
          options={labelOptions}
          value={labels}
          onChange={(v) => void save(v)}
        />
      </Popover>
    </>
  );
}