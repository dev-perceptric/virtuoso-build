import { AppConnectionWithoutSensitiveData } from '@activepieces/shared';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { t } from 'i18next';
import { Lock, Users } from 'lucide-react';
import { useState } from 'react';
import { toast } from 'sonner';

import { api } from '@/lib/api';
import { authenticationSession } from '@/lib/authentication-session';
import { cn } from '@/lib/utils';
import { vbApprovalsHooks } from '@/vb/approvals/approvals-api';

export function useShowsConnectionAccess(
  connections: AppConnectionWithoutSensitiveData[],
): boolean {
  const enabled = vbApprovalsHooks.useEnabled();
  return enabled || connections.some((item) => accessOf(item) === 'private');
}

export function ConnectionAccessSwitch({
  connection,
}: {
  connection: AppConnectionWithoutSensitiveData;
}) {
  const enabled = vbApprovalsHooks.useEnabled();
  const queryClient = useQueryClient();
  const access = accessOf(connection);
  const change = useMutation({
    mutationFn: (next: ConnectionAccess) =>
      api.post<AppConnectionWithoutSensitiveData>(
        `/v1/vb/connections/${connection.id}/access`,
        { access: next },
      ),
    onSuccess: () =>
      queryClient.invalidateQueries({ queryKey: ['app-connections'] }),
    onError: () => toast.error(t('Could not change who can use this.')),
  });
  const isOwner =
    connection.ownerId === authenticationSession.getCurrentUserId();
  const usedByFlow = (connection.flowIds ?? []).length > 0;
  const canChange =
    isOwner &&
    connection.scope === 'PROJECT' &&
    (access === 'private' || (enabled && !usedByFlow));

  if (!canChange) {
    return (
      <span
        className="inline-flex items-center gap-1.5 text-sm text-gray-11"
        title={
          isOwner && usedByFlow
            ? t('A flow uses this, so it stays shared with the team.')
            : undefined
        }
      >
        <AccessIcon access={access} />
        {accessLabel(access)}
      </span>
    );
  }
  return (
    <AccessButtons
      access={access}
      disabled={change.isPending}
      onChange={(next) => change.mutate(next)}
      compact
      label={t('Who can use {name}', { name: connection.displayName })}
    />
  );
}

export function NewConnectionAccess({
  onChange,
}: {
  onChange: (access: ConnectionAccess) => void;
}) {
  const enabled = vbApprovalsHooks.useEnabled();
  const [access, setAccess] = useState<ConnectionAccess>('team');
  if (!enabled) {
    return null;
  }
  return (
    <div className="mt-4 flex flex-col gap-2">
      <span className="text-sm font-medium">{t('Who can use it')}</span>
      <AccessButtons
        access={access}
        disabled={false}
        onChange={(next) => {
          setAccess(next);
          onChange(next);
        }}
        label={t('Who can use it')}
      />
      <p className="text-xs text-gray-11">
        {access === 'private'
          ? t('Only you can use it, in Chat and agents. Flows cannot use it.')
          : t('Everyone who can edit this project can use it.')}
      </p>
    </div>
  );
}

function AccessButtons({
  access,
  disabled,
  compact = false,
  onChange,
  label,
}: {
  access: ConnectionAccess;
  disabled: boolean;
  compact?: boolean;
  onChange: (access: ConnectionAccess) => void;
  label: string;
}) {
  return (
    <div
      role="group"
      aria-label={label}
      className="inline-flex w-fit rounded-md bg-gray-3 p-0.5"
    >
      {ACCESS_OPTIONS.map((option) => (
        <button
          key={option}
          type="button"
          disabled={disabled}
          aria-pressed={option === access}
          onClick={() => option !== access && onChange(option)}
          className={cn(
            'inline-flex items-center gap-1.5 whitespace-nowrap rounded px-2.5 py-1 text-xs text-gray-11 disabled:opacity-60',
            option === access && 'bg-gray-1 font-medium text-gray-12 shadow-sm',
          )}
        >
          {!compact && <AccessIcon access={option} />}
          {accessLabel(option)}
        </button>
      ))}
    </div>
  );
}

function AccessIcon({ access }: { access: ConnectionAccess }) {
  const Icon = access === 'private' ? Lock : Users;
  return <Icon className="size-3.5 shrink-0" />;
}

function accessOf(
  connection: Pick<AppConnectionWithoutSensitiveData, 'privateToUserId'>,
): ConnectionAccess {
  return typeof connection.privateToUserId === 'string' ? 'private' : 'team';
}

function accessLabel(access: ConnectionAccess): string {
  return access === 'private' ? t('Only me') : t('Team');
}

const ACCESS_OPTIONS: ConnectionAccess[] = ['private', 'team'];

type ConnectionAccess = 'private' | 'team';
