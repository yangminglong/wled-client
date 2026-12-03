/** Oberfläche und Sync-Schnittstellen: reine Tabellenseiten über die JSON-Schnittstelle. */

import { JsonShell, useJsonSave, type JsonCtx } from './JsonPage';

export function UiPage({ ctx }: { ctx: JsonCtx }) {
  const save = useJsonSave('ui-settings', ctx);
  return <JsonShell page="ui-settings" ctx={ctx} save={save} />;
}

export function SyncPage({ ctx }: { ctx: JsonCtx }) {
  const save = useJsonSave('sync', ctx);
  return <JsonShell page="sync" ctx={ctx} save={save} />;
}
