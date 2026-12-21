'use client';

import { useState } from 'react';

import { useCan } from '@/components/ui/gate';

import { providersApi } from '@/features/providers/api';
import {
  TestConnection,
  type TestState,
} from '@/features/providers/components/test-connection';

/** Runs `POST /providers/{provider}:test` with `{ deployment }` — rerank/embed/chat probe for that deployment. */
export function DeploymentTestConnection({
  provider,
  deployment,
  onDone,
  compact,
}: {
  provider: string;
  deployment: string;
  onDone?: () => void;
  /** Table row: button only, no extra vertical gap. */
  compact?: boolean;
}) {
  const canTest = useCan('testProvider');
  const [test, setTest] = useState<TestState | null>(null);
  const [busy, setBusy] = useState(false);
  if (!canTest) return null;

  return (
    <TestConnection
      test={test}
      of={deployment}
      busy={busy}
      label={compact ? 'Test' : 'Test connection'}
      onTest={() => {
        setBusy(true);
        void providersApi
          .test(provider, { deployment })
          .then(
            (result) => setTest({ of: deployment, result, error: null }),
            (error) => setTest({ of: deployment, result: null, error }),
          )
          .finally(() => {
            setBusy(false);
            void onDone?.();
          });
      }}
    />
  );
}