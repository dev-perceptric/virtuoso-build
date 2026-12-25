import { t } from 'i18next';
import { ChevronRight, Pencil, Send } from 'lucide-react';
import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';

import { Button } from '@/components/ui/button';
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from '@/components/ui/collapsible';
import { Separator } from '@/components/ui/separator';
import { Skeleton } from '@/components/ui/skeleton';
import { Textarea } from '@/components/ui/textarea';
import { PieceIconWithPieceName } from '@/features/pieces/components/piece-icon-from-name';
import { cn } from '@/lib/utils';

import { ApprovalCards } from '../approvals/approval-card';

import { AgentAvatar } from './agent-avatar';
import { agentCardUtils } from './agent-card-utils';
import { TranscriptEntry, VbAgentRun, vbAgentsHooks } from './agents-api';

export function VbAgentPage() {
  const { agentId = '' } = useParams<{ agentId: string }>();
  const { data: agent } = vbAgentsHooks.useAgent(agentId);
  const { data: runs } = vbAgentsHooks.useRuns(agentId);
  const start = vbAgentsHooks.useStart(agentId);
  const [prompt, setPrompt] = useState('');
  const [selectedRunId, setSelectedRunId] = useState<string | null>(null);
  const selected = runs?.find((run) => run.id === selectedRunId) ?? runs?.[0];

  if (agent === undefined) {
    return <Skeleton className="m-10 h-64" />;
  }

  const send = async () => {
    const run = await start.mutateAsync(prompt);
    setSelectedRunId(run.id);
    setPrompt('');
  };

  return (
    <div className="mx-auto grid w-full max-w-6xl grid-cols-1 gap-8 px-6 py-10 lg:grid-cols-[1fr_320px]">
      <div className="flex min-h-[60vh] flex-col gap-4">
        <div className="flex items-center gap-3">
          <AgentAvatar seed={agent.avatarSeed} size={32} />
          <h1 className="text-xl font-semibold">{agent.name}</h1>
        </div>
        <div className="flex flex-1 flex-col gap-3 rounded-lg border p-4">
          {selected === undefined ? (
            <p className="text-sm text-gray-11">
              {t('Ask the agent to do something to start.')}
            </p>
          ) : (
            <RunTranscript run={selected} />
          )}
        </div>
        <div className="flex items-end gap-2">
          <Textarea
            value={prompt}
            placeholder={t('Give the agent a task')}
            onChange={(event) => setPrompt(event.target.value)}
          />
          <Button
            onClick={send}
            disabled={prompt.trim().length === 0 || start.isPending}
            aria-label={t('Send')}
          >
            <Send className="size-4" />
          </Button>
        </div>
        {start.isError && (
          <p className="text-sm text-danger-11">
            {t('Could not start the agent. Try again.')}
          </p>
        )}
      </div>
      <aside className="flex flex-col gap-6">
        <div className="flex flex-col gap-3 rounded-lg border p-4">
          <div className="flex items-center justify-between">
            <span className="text-sm font-medium">{t('Settings')}</span>
            <Button variant="ghost" size="sm" asChild>
              <Link to={`/agents/${agent.id}/edit`}>
                <Pencil className="size-4" />
                {t('Edit')}
              </Link>
            </Button>
          </div>
          <SettingRow
            label={t('Model')}
            value={agent.tier === 'smart' ? t('Smart') : t('Fast')}
          />
          <SettingRow label={t('Max steps')} value={String(agent.maxSteps)} />
          <SettingRow
            label={t('Output fields')}
            value={
              agent.outputFields.length === 0
                ? t('Text answer')
                : agent.outputFields.map((field) => field.name).join(', ')
            }
          />
          <div className="flex flex-wrap gap-1.5">
            {[...new Set(agent.tools.map((tool) => tool.pieceName))].map(
              (pieceName) => (
                <PieceIconWithPieceName
                  key={pieceName}
                  pieceName={pieceName}
                  size="sm"
                  border={false}
                />
              ),
            )}
          </div>
        </div>
        <div className="flex flex-col gap-2">
          <span className="text-sm font-medium">{t('Run history')}</span>
          {(runs ?? []).length === 0 && (
            <span className="text-sm text-gray-11">{t('Never run')}</span>
          )}
          {(runs ?? []).map((run) => (
            <button
              key={run.id}
              type="button"
              onClick={() => setSelectedRunId(run.id)}
              className={cn(
                'flex flex-col items-start gap-0.5 rounded-md border px-3 py-2 text-left text-sm hover:bg-gray-2',
                run.id === selected?.id && 'border-gray-8 bg-gray-2',
              )}
            >
              <span className="line-clamp-1">{run.prompt}</span>
              <span
                className={cn(
                  'text-xs',
                  run.status === 'failed' ? 'text-red-600' : 'text-gray-11',
                )}
              >
                {runSummary({ run, now: Date.now() })}
              </span>
            </button>
          ))}
        </div>
      </aside>
    </div>
  );
}

function RunTranscript({ run }: { run: VbAgentRun }) {
  return (
    <div className="flex flex-col gap-3">
      {run.transcript.map((entry, index) => (
        <TranscriptBlock key={index} entry={entry} />
      ))}
      {run.status === 'running' && (
        <p className="text-sm text-gray-11">{t('Working…')}</p>
      )}
      {run.status === 'waiting' && (
        <p className="text-sm text-gray-11">
          {t('The agent is waiting. It carries on after the answer.')}
        </p>
      )}
      {run.status === 'failed' && (
        <p className="text-sm text-red-600">{`${t('Failed')}: ${errorText(
          run.error,
        )}`}</p>
      )}
      {run.status === 'succeeded' && run.output !== null && (
        <pre className="overflow-x-auto rounded-md bg-gray-2 p-3 text-xs">
          {JSON.stringify(run.output, null, 2)}
        </pre>
      )}
    </div>
  );
}

function TranscriptBlock({ entry }: { entry: TranscriptEntry }) {
  if (entry.type === 'user') {
    return (
      <div className="self-end whitespace-pre-wrap rounded-lg bg-gray-3 px-3 py-2 text-sm">
        {entry.text}
      </div>
    );
  }
  if (entry.type === 'approval') {
    return <ApprovalCards ids={[entry.approvalId]} place="agent" />;
  }
  if (entry.type === 'text') {
    return <p className="whitespace-pre-wrap text-sm">{entry.text}</p>;
  }
  return (
    <Collapsible className="rounded-md border">
      <CollapsibleTrigger className="group flex w-full items-center gap-2 px-3 py-2 text-sm">
        <ChevronRight className="size-4 transition-transform group-data-[state=open]:rotate-90" />
        <span className="font-mono text-xs">{entry.tool}</span>
        <span
          className={cn(
            'ml-auto text-xs',
            entry.ok ? 'text-green-600' : 'text-red-600',
          )}
        >
          {entry.ok ? t('Done') : t('Failed')}
        </span>
      </CollapsibleTrigger>
      <CollapsibleContent className="flex flex-col gap-2 px-3 pb-3">
        <Separator />
        <span className="text-xs text-gray-11">{t('Input')}</span>
        <pre className="overflow-x-auto rounded bg-gray-2 p-2 text-xs">
          {JSON.stringify(entry.input, null, 2)}
        </pre>
        <span className="text-xs text-gray-11">{t('Output')}</span>
        <pre className="overflow-x-auto rounded bg-gray-2 p-2 text-xs">
          {JSON.stringify(entry.output, null, 2)}
        </pre>
      </CollapsibleContent>
    </Collapsible>
  );
}

function SettingRow({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-center justify-between gap-2 text-sm">
      <span className="text-gray-11">{label}</span>
      <span className="truncate">{value}</span>
    </div>
  );
}

function errorText(error: string | null): string {
  if (error === 'interrupted') {
    return t('The app restarted while the agent was working. Try again.');
  }
  if (error === 'ai_limit_reached') {
    return t('Your company has used its AI limit for this month.');
  }
  if (error === 'plan_read_only') {
    return t(
      "Changes are paused until your company's plan is sorted out. An admin can fix it on the Plan page.",
    );
  }
  if (error === 'no_ai_provider') {
    return t('No AI is set up yet');
  }
  return error ?? t('unknown error');
}

function statusLabel(status: VbAgentRun['status']): string {
  const labels: Record<VbAgentRun['status'], string> = {
    running: t('Running'),
    waiting: t('Waiting for approval'),
    succeeded: t('Succeeded'),
    failed: t('Failed'),
  };
  return labels[status];
}

function runSummary({ run, now }: { run: VbAgentRun; now: number }): string {
  const { ago } = agentCardUtils.lastRunLabel({ lastRun: run, now });
  const parts = [
    statusLabel(run.status),
    ago === null ? t('Never run') : t('Ran {ago} ago', { ago }),
    run.source === 'flow' ? t('from a flow') : null,
  ];
  return parts.filter((part) => part !== null).join(' · ');
}
