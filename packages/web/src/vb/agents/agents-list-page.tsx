import { useQuery } from '@tanstack/react-query';
import { t } from 'i18next';
import { Plus, Search, Settings } from 'lucide-react';
import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';

import { DataFetchErrorState } from '@/components/custom/data-fetch-error-state';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Skeleton } from '@/components/ui/skeleton';

import { vbAuth } from '../auth/use-vb-session';

import { AgentCard } from './agent-card';
import { vbAgentsHooks } from './agents-api';

export function VbAgentsListPage() {
  const { data, isLoading, isError, refetch } = vbAgentsHooks.useAgents();
  const [search, setSearch] = useState('');
  const now = Date.now();
  const agents = useMemo(() => {
    const needle = search.trim().toLowerCase();
    return (data ?? []).filter(
      (agent) =>
        needle.length === 0 ||
        agent.name.toLowerCase().includes(needle) ||
        agent.description.toLowerCase().includes(needle),
    );
  }, [data, search]);

  return (
    <div className="mx-auto flex w-full max-w-5xl flex-col gap-8 px-6 py-10">
      <div className="flex items-center justify-between gap-4">
        <h1 className="text-2xl font-semibold">{t('Agents')}</h1>
        <div className="flex items-center gap-2">
          <Button variant="outline" size="icon" asChild>
            <Link to="/settings" aria-label={t('Settings')}>
              <Settings className="size-4" />
            </Link>
          </Button>
          <Button
            asChild
            className="bg-gray-12 text-gray-1 hover:bg-gray-12/90"
          >
            <Link to="/agents/new">
              <Plus className="size-4" />
              {t('New agent')}
            </Link>
          </Button>
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <div className="relative w-full max-w-xs">
          <Search className="absolute left-2.5 top-2.5 size-4 text-gray-11" />
          <Input
            className="pl-8"
            placeholder={t('Search agents')}
            value={search}
            onChange={(event) => setSearch(event.target.value)}
          />
        </div>
        <WorkspaceFilter />
        <span className="ml-auto text-sm text-gray-11">
          {t('{count, plural, =1 {1 agent} other {# agents}}', {
            count: agents.length,
          })}
        </span>
      </div>
      {isError && (
        <DataFetchErrorState entity={t('agents')} onRetry={() => refetch()} />
      )}
      {!isError && isLoading && (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          <Skeleton className="h-44" />
          <Skeleton className="h-44" />
        </div>
      )}
      {!isError && !isLoading && agents.length === 0 && (
        <div className="rounded-lg border border-dashed p-10 text-center text-sm text-gray-11">
          {search.length > 0
            ? t('No agents match your search')
            : t('No agents yet. Create one to hand off work.')}
        </div>
      )}
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        {agents.map((agent) => (
          <AgentCard key={agent.id} agent={agent} now={now} />
        ))}
      </div>
    </div>
  );
}

function WorkspaceFilter() {
  const store = vbAuth.store();
  const { data } = useQuery({
    queryKey: ['vb-workspaces'],
    queryFn: () => store!.listWorkspaces(),
    enabled: store !== null,
    staleTime: WORKSPACES_STALE_MS,
  });
  if (store === null || data === undefined) {
    return null;
  }
  const switchTo = async (workspaceId: string) => {
    if (workspaceId === data.currentWorkspaceId) {
      return;
    }
    await store.switchWorkspace(workspaceId);
    window.location.assign('/agents');
  };
  return (
    <Select value={data.currentWorkspaceId} onValueChange={switchTo}>
      <SelectTrigger className="w-48">
        <SelectValue placeholder={t('Workspace')} />
      </SelectTrigger>
      <SelectContent>
        {data.workspaces.map((workspace) => (
          <SelectItem key={workspace.id} value={workspace.id}>
            {workspace.name}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

const WORKSPACES_STALE_MS = 60_000;
