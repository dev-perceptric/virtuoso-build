import { Permission } from '@activepieces/core-utils';
import {
  AppConnectionScope,
  AppConnectionWithoutSensitiveData,
} from '@activepieces/shared';
import { t } from 'i18next';
import { useState } from 'react';

import { CreateOrEditConnectionDialog } from '@/app/connections/create-edit-connection-dialog';
import { Button } from '@/components/ui/button';
import { PieceIconWithPieceName } from '@/features/pieces/components/piece-icon-from-name';
import { piecesHooks } from '@/features/pieces/hooks/pieces-hooks';
import { useAuthorization } from '@/hooks/authorization-hooks';

import { vbChatCardsHooks } from './chat-cards-api';

export function AppLoginPicker({
  pieceName,
  appName,
  why,
  disabled,
  onPick,
}: {
  pieceName: string;
  appName: string;
  why: string;
  disabled: boolean;
  onPick: (login: PickedLogin) => void;
}) {
  const { checkAccess } = useAuthorization();
  const mayConnect = checkAccess(Permission.WRITE_APP_CONNECTION);
  const { logins, isPending, refresh } = vbChatCardsHooks.useLogins({
    pieceName,
    enabled: !disabled,
  });
  const { pieceModel } = piecesHooks.usePiece({
    name: pieceName,
    enabled: !disabled,
  });
  const [dialog, setDialog] = useState<DialogState>({
    open: false,
    reconnect: null,
  });
  const isFirst = logins.length === 0;

  const onClosed = (
    open: boolean,
    saved?: AppConnectionWithoutSensitiveData,
  ) => {
    setDialog((before) => ({ ...before, open }));
    if (saved !== undefined) {
      refresh().catch(() => undefined);
      onPick({ externalId: saved.externalId, name: saved.displayName });
    }
  };

  return (
    <div className="flex flex-col gap-3 px-4 py-3">
      <div className="flex flex-wrap items-center gap-3">
        <PieceIconWithPieceName
          pieceName={pieceName}
          size="sm"
          border={false}
        />
        <div className="flex min-w-40 flex-1 flex-col">
          <span className="text-sm font-medium">
            {isFirst
              ? t('Connect {app}', { app: appName })
              : t('Which {app} account?', { app: appName })}
          </span>
          <span className="text-xs text-gray-11">{why}</span>
        </div>
        {mayConnect && !isPending && (
          <Button
            size="sm"
            variant={isFirst ? 'default' : 'ghost'}
            disabled={disabled || pieceModel === undefined}
            aria-label={t('Connect {app}', { app: appName })}
            onClick={() => setDialog({ open: true, reconnect: null })}
          >
            {isFirst ? t('Connect') : t('Add another')}
          </Button>
        )}
      </div>
      {!mayConnect && !isPending && isFirst && (
        <p className="text-sm text-gray-11">
          {t('Ask someone who runs this project to connect {app}.', {
            app: appName,
          })}
        </p>
      )}
      {logins.length > 0 && (
        <ul className="flex max-h-60 flex-col gap-1.5 overflow-y-auto">
          {logins.map((login) => {
            const works = vbChatCardsHooks.isWorking(login.status);
            return (
              <li
                key={login.id}
                className="flex items-center gap-3 rounded-lg border px-3 py-2 text-sm"
              >
                <span className="min-w-0 flex-1 truncate">
                  {login.displayName}
                </span>
                {works ? (
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={disabled}
                    aria-label={t('Use {name}', { name: login.displayName })}
                    onClick={() =>
                      onPick({
                        externalId: login.externalId,
                        name: login.displayName,
                      })
                    }
                  >
                    {t('Use this')}
                  </Button>
                ) : (
                  mayConnect && (
                    <Button
                      size="sm"
                      variant="outline"
                      disabled={disabled || pieceModel === undefined}
                      onClick={() =>
                        setDialog({ open: true, reconnect: login })
                      }
                    >
                      {t('Reconnect')}
                    </Button>
                  )
                )}
              </li>
            );
          })}
        </ul>
      )}
      {pieceModel !== undefined && dialog.open && (
        <CreateOrEditConnectionDialog
          piece={pieceModel}
          open={dialog.open}
          setOpen={onClosed}
          reconnectConnection={dialog.reconnect}
          isGlobalConnection={
            dialog.reconnect?.scope === AppConnectionScope.PLATFORM
          }
        />
      )}
    </div>
  );
}

type DialogState = {
  open: boolean;
  reconnect: AppConnectionWithoutSensitiveData | null;
};

export type PickedLogin = { externalId: string; name: string };
