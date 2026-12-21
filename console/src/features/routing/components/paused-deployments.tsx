'use client';

import { Badge } from '@/components/ui/badge';
import { Gate } from '@/components/ui/gate';
import { Icon } from '@/components/ui/icon';
import { EmptyAction } from '@/components/ui/states';
import type { DeploymentHealth } from '@/lib/api/types';
import { formatPercent, plural } from '@/lib/format';
import { cn } from '@/lib/cn';

import { resumeNow } from '@/features/models/components/deployment-runtime';
import { runtimeStatus } from '@/features/models/deployment-state';
import { healthName } from '@/features/models/types';
import { formatRelative } from '@/lib/time';

const STATE_LABEL: Record<DeploymentHealth['state'], string> = {
  closed: 'Healthy',
  open: 'Paused',
  half_open: 'Testing',
  disabled: 'Turned off',
};

function cooldownLeft(h: DeploymentHealth, now: Date): string {
  const until = h.open_until ?? h.cooldown_until;
  if (!until) return h.state === 'half_open' ? 'testing with a trial request' : 'retry pending';
  const left = new Date(until).getTime() - now.getTime();
  if (left <= 0) return 'about to be tested again';
  return `retried ${formatRelative(until, now)}`;
}

/**
 * Deployments paused after errors: collapsed by default under Routing policy so the rule list
 * stays primary; each row can be resumed when the operator has permission.
 */
export function PausedDeploymentsNotice({
  items,
  onResumed,
  variant = 'banner',
}: {
  items: DeploymentHealth[];
  onResumed: () => void | Promise<void>;
  /** `banner` sits under the page header; `panel` is the Health tab list. */
  variant?: 'banner' | 'panel';
}) {
  if (items.length === 0) return null;
  const now = new Date();
  const summary =
    items.length === 1
      ? `${healthName(items[0]!)} is paused after errors`
      : `${plural(items.length, 'deployment')} paused after errors`;

  const list = (
    <ul
      aria-label="Paused deployments"
      className={cn('flex flex-col', variant === 'banner' && 'gap-3 pb-3 pt-1')}
    >
      {items.map((h) => {
        const name = healthName(h);
        const status = runtimeStatus(h);
        return (
          <li
            key={name}
            className={cn(
              'flex flex-col gap-1 text-ui',
              variant === 'panel' && 'border-b border-line py-2 last:border-0',
            )}
          >
            <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
              <span className="mono font-semibold text-fg">{name}</span>
              <Badge tone={h.state === 'half_open' ? 'warn' : 'error'}>{STATE_LABEL[h.state]}</Badge>
              {status.action === 'reset' ? (
                <Gate operation="resetDeployment" mode="hide">
                  <EmptyAction onClick={() => void resumeNow(name, onResumed)}>Resume now</EmptyAction>
                </Gate>
              ) : null}
            </div>
            <span className="text-caption text-muted">
              {plural(h.window.failures, 'failure')} in its last {plural(h.window.requests, 'request')}
              {h.trip_error_rate != null
                ? ` · tripped at ${formatPercent(h.trip_error_rate, 1)} errors`
                : ''}
              {` · ${cooldownLeft(h, now)}`}
              {h.trips > 1 ? ` · paused ${plural(h.trips, 'time')}` : ''}
              {variant === 'banner' ? '. Requests go to the next deployment until it recovers.' : ''}
            </span>
          </li>
        );
      })}
    </ul>
  );

  if (variant === 'panel') {
    return (
      <details className="group min-w-0">
        <summary className="flex w-full cursor-pointer list-none items-center gap-2 py-2 text-ui font-medium text-fg hover:text-accent [&::-webkit-details-marker]:hidden">
          <Icon
            name="chevronRight"
            size={14}
            className="shrink-0 text-muted transition-transform group-open:rotate-90"
          />
          <span>{summary}</span>
        </summary>
        {list}
      </details>
    );
  }

  return (
    <details className="group border-b border-line bg-raised px-gutter py-2 max-sm:px-gutter-sm">
      <summary className="flex cursor-pointer list-none items-center gap-2 text-ui font-semibold text-fg [&::-webkit-details-marker]:hidden">
        <Icon name="alertCircle" size={16} className="shrink-0 text-error" />
        <Icon
          name="chevronRight"
          size={14}
          className="shrink-0 text-muted transition-transform group-open:rotate-90"
        />
        <span className="min-w-0 flex-1">{summary}</span>
      </summary>
      <div className="pl-8">{list}</div>
    </details>
  );
}