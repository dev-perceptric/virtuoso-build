import { useQuery } from '@tanstack/react-query';
import { t } from 'i18next';
import { Building2, Check, ChevronsUpDown } from 'lucide-react';

import { TextWithTooltip } from '@/components/custom/text-with-tooltip';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import {
  SidebarGroup,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
} from '@/components/ui/sidebar-shadcn';

import { VbWorkspace } from './auth/token-store';
import { vbAuth } from './auth/use-vb-session';

export function VbWorkspaceSwitcher() {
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

  const current = data.workspaces.find(
    (workspace) => workspace.id === data.currentWorkspaceId,
  );
  const switchTo = async (workspaceId: string) => {
    if (workspaceId === data.currentWorkspaceId) {
      return;
    }
    await store.switchWorkspace(workspaceId);
    window.location.assign('/');
  };

  return (
    <SidebarGroup>
      <SidebarMenu>
        <SidebarMenuItem>
          <DropdownMenu modal>
            <DropdownMenuTrigger asChild>
              <SidebarMenuButton
                data-testid="vb-workspace-switcher"
                aria-label={t('Switch workspace')}
                className="h-9"
              >
                <Building2 className="size-4 shrink-0 text-gray-11" />
                <TextWithTooltip tooltipMessage={current?.name ?? ''}>
                  <span className="min-w-0 flex-1 truncate font-medium text-gray-12">
                    {current?.name ?? t('Workspace')}
                  </span>
                </TextWithTooltip>
                <ChevronsUpDown className="ml-auto size-4 text-gray-9" />
              </SidebarMenuButton>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="start" className="min-w-64">
              {groupWorkspaces(data.workspaces).map((group, index) => (
                <DropdownMenuGroup key={group.key}>
                  {index > 0 && <DropdownMenuSeparator />}
                  <DropdownMenuLabel className="text-xs text-gray-11">
                    {group.agencyName ?? t('Your workspaces')}
                  </DropdownMenuLabel>
                  {group.workspaces.map((workspace) => (
                    <DropdownMenuItem
                      key={workspace.id}
                      onSelect={() => switchTo(workspace.id)}
                    >
                      <span className="min-w-0 flex-1 truncate">
                        {workspace.name}
                      </span>
                      {workspace.id === data.currentWorkspaceId && (
                        <Check className="size-4" />
                      )}
                    </DropdownMenuItem>
                  ))}
                </DropdownMenuGroup>
              ))}
            </DropdownMenuContent>
          </DropdownMenu>
        </SidebarMenuItem>
      </SidebarMenu>
    </SidebarGroup>
  );
}

function groupWorkspaces(workspaces: VbWorkspace[]): WorkspaceGroup[] {
  const own: WorkspaceGroup = { key: 'own', agencyName: null, workspaces: [] };
  const byAgency = workspaces.reduce<Map<string, WorkspaceGroup>>(
    (groups, workspace) => {
      if (workspace.agency === null) {
        return groups;
      }
      const existing = groups.get(workspace.agency.id);
      return new Map(groups).set(workspace.agency.id, {
        key: workspace.agency.id,
        agencyName: workspace.agency.name,
        workspaces: [...(existing?.workspaces ?? []), workspace],
      });
    },
    new Map(),
  );
  const ownGroup = {
    ...own,
    workspaces: workspaces.filter((workspace) => workspace.agency === null),
  };
  return [ownGroup, ...byAgency.values()].filter(
    (group) => group.workspaces.length > 0,
  );
}

const WORKSPACES_STALE_MS = 60_000;

type WorkspaceGroup = {
  key: string;
  agencyName: string | null;
  workspaces: VbWorkspace[];
};
