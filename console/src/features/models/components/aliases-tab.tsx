'use client';

import Link from 'next/link';
import { useMemo, useState } from 'react';

import { useScopedHref } from '@/components/layout/url-sync';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Gate, useCan } from '@/components/ui/gate';
import { Section } from '@/components/ui/layout';
import { MenuButton } from '@/components/ui/menu';
import { EmptyState } from '@/components/ui/states';
import { ExportCsvButton, Table, Td, Th, Tr } from '@/components/ui/table';
import { formatCount, plural } from '@/lib/format';

import { useCatalog } from '../store';
import type { ModelView } from '../types';
import { AliasDialog, paramCount, RemoveAliasDialog } from './alias-dialog';

interface AliasRow {
  alias: string;
  model: string;
  description: string;
  owner: string;
  /** The parameters it sets or removes. */
  params: number;
  requests: number | null;
}

type AliasSort = 'alias' | 'model' | 'requests';

function sortAliasRows(rows: AliasRow[], sort: AliasSort, dir: 'asc' | 'desc'): AliasRow[] {
  const sign = dir === 'asc' ? 1 : -1;
  return [...rows].sort((a, b) => {
    if (sort === 'requests') {
      const av = a.requests ?? -1;
      const bv = b.requests ?? -1;
      if (av !== bv) return sign * (av - bv);
      return a.alias.localeCompare(b.alias);
    }
    const left = sort === 'model' ? a.model : a.alias;
    const right = sort === 'model' ? b.model : b.alias;
    const cmp = left.localeCompare(right);
    return cmp !== 0 ? sign * cmp : a.alias.localeCompare(b.alias);
  });
}

/** Every alias across the catalog, with its Model, owner and 30-day requests; added, edited and removed here. */
export function AliasesTab({
  views,
  onOpenModel,
}: {
  views: ModelView[];
  onOpenModel: (name: string) => void;
}) {
  const routingHref = useScopedHref('/routing/');
  const requested = useCatalog((s) => s.requested.data);
  const canEdit = useCan('replaceModel');
  const [dialog, setDialog] = useState<
    | { kind: 'edit'; model: string | null; alias: string | null }
    | { kind: 'remove'; model: string; alias: string }
    | null
  >(null);
  const [sort, setSort] = useState<{ key: AliasSort; dir: 'asc' | 'desc' }>({
    key: 'alias',
    dir: 'asc',
  });
  const toggleSort = (key: AliasSort) =>
    setSort((s) =>
      s.key === key ? { key, dir: s.dir === 'asc' ? 'desc' : 'asc' } : { key, dir: 'asc' },
    );
  const rows = useMemo(() => {
    const raw: AliasRow[] = views.flatMap((v) =>
      Object.entries(v.model.spec.aliases ?? {}).map(([alias, a]) => ({
        alias,
        model: v.name,
        description: a.description ?? '',
        owner: a.owner ?? '',
        params: paramCount(a.params),
        requests: requested ? (requested.get(alias) ?? 0) : null,
      })),
    );
    return sortAliasRows(raw, sort.key, sort.dir);
  }, [views, requested, sort]);
  return (
    <>
      <Section
        flush
        title="Aliases"
        subtitle={
          <>
            Another name apps can send for a model, with its own settings. Rules by team, tag or size are on{' '}
            <Link href={routingHref} className="text-accent hover:underline">
              Routing policy
            </Link>
            .
          </>
        }
        actions={
          <>
            {rows.length > 0 ? (
              <ExportCsvButton
                filename="aliases.csv"
                rows={rows}
                columns={[
                  { header: 'alias', value: (r) => r.alias },
                  { header: 'model', value: (r) => r.model },
                  { header: 'owner', value: (r) => r.owner },
                  { header: 'description', value: (r) => r.description },
                  { header: 'requests_30d', value: (r) => r.requests },
                ]}
              />
            ) : null}
            <Gate operation="replaceModel" mode="hide">
              <Button
                size="sm"
                icon="plus"
                onClick={() => setDialog({ kind: 'edit', model: null, alias: null })}
              >
                Add alias
              </Button>
            </Gate>
          </>
        }
      >
        {rows.length === 0 ? (
          <EmptyState
            size="sm"
            title="No aliases"
            description="Give a model a second name, such as chat-default, that apps can send."
          />
        ) : (
          <div className="overflow-x-auto">
            <Table label="Aliases">
              <thead>
                <tr>
                  <Th sort={sort.key === 'alias' ? sort.dir : null} onSort={() => toggleSort('alias')}>
                    Alias
                  </Th>
                  <Th sort={sort.key === 'model' ? sort.dir : null} onSort={() => toggleSort('model')}>
                    Model
                  </Th>
                  <Th>Owner</Th>
                  <Th>Description</Th>
                  <Th
                    numeric
                    sort={sort.key === 'requests' ? sort.dir : null}
                    onSort={() => toggleSort('requests')}
                  >
                    Requests, 30 days
                  </Th>
                  {canEdit ? (
                    <Th className="w-12">
                      <span className="sr-only">Actions</span>
                    </Th>
                  ) : null}
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => (
                  <Tr key={`${r.model}/${r.alias}`}>
                    <Td mono className="text-accent">
                      <span className="flex items-center gap-2">
                        @{r.alias}
                        {r.params > 0 ? <Badge mono>sets {plural(r.params, 'param')}</Badge> : null}
                      </span>
                    </Td>
                    <Td mono>
                      <button
                        type="button"
                        className="hover:text-accent hover:underline"
                        onClick={() => onOpenModel(r.model)}
                      >
                        {r.model}
                      </button>
                    </Td>
                    <Td muted>{r.owner || '—'}</Td>
                    <Td muted>{r.description || '—'}</Td>
                    <Td numeric>{r.requests === null ? '—' : formatCount(r.requests)}</Td>
                    {canEdit ? (
                      <Td>
                        <MenuButton
                          iconOnly
                          icon="more"
                          variant="ghost"
                          size="sm"
                          align="right"
                          label={`Actions for @${r.alias}`}
                          items={[
                            {
                              label: 'Edit',
                              icon: 'edit',
                              onSelect: () => setDialog({ kind: 'edit', model: r.model, alias: r.alias }),
                            },
                            {
                              label: 'Remove',
                              icon: 'trash',
                              danger: true,
                              onSelect: () => setDialog({ kind: 'remove', model: r.model, alias: r.alias }),
                            },
                          ]}
                        />
                      </Td>
                    ) : null}
                  </Tr>
                ))}
              </tbody>
            </Table>
          </div>
        )}
      </Section>
      {dialog?.kind === 'edit' ? (
        <AliasDialog model={dialog.model} alias={dialog.alias} onClose={() => setDialog(null)} />
      ) : null}
      {dialog?.kind === 'remove' ? (
        <RemoveAliasDialog model={dialog.model} alias={dialog.alias} onClose={() => setDialog(null)} />
      ) : null}
    </>
  );
}
