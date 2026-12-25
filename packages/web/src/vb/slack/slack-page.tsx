import { t } from 'i18next';
import { Hash } from 'lucide-react';

import { SettingsPanel, SettingsRow } from '@/app/components/admin';
import { DataFetchErrorState } from '@/components/custom/data-fetch-error-state';
import { ConfirmationDeleteDialog } from '@/components/custom/delete-dialog';
import { Button } from '@/components/ui/button';
import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from '@/components/ui/empty';
import { Skeleton } from '@/components/ui/skeleton';

import { SlackSignInKind, SlackStatus, vbSlackHooks } from './slack-api';
import { slackUtils } from './slack-utils';

export function VbSlackPage() {
  const { data, isLoadingError, refetch } = vbSlackHooks.useStatus();
  if (isLoadingError) {
    return (
      <div className="p-10">
        <DataFetchErrorState entity="Slack" onRetry={() => refetch()} />
      </div>
    );
  }
  if (data === undefined) {
    return <Skeleton className="m-10 h-64" />;
  }
  if (!data.isReady) {
    return (
      <Empty className="h-full">
        <EmptyHeader>
          <EmptyMedia variant="icon">
            <Hash />
          </EmptyMedia>
          <EmptyTitle>{t('Slack is not turned on yet')}</EmptyTitle>
          <EmptyDescription>
            {t('The server operator can turn this on.')}
          </EmptyDescription>
        </EmptyHeader>
      </Empty>
    );
  }
  return <SlackSettings status={data} />;
}

function SlackSettings({ status }: { status: SlackStatus }) {
  const signIn = vbSlackHooks.useStartSignIn();
  const { me, workspace, canManage, canReply } = status;
  const start = (kind: SlackSignInKind) => signIn.mutate(kind);
  const isStarting = (kind: SlackSignInKind) =>
    signIn.variables === kind && (signIn.isPending || signIn.isSuccess);

  return (
    <div className="h-full overflow-y-auto">
      <div className="mx-auto flex w-full max-w-3xl flex-col gap-6 px-6 py-10">
        <div className="flex flex-col gap-1">
          <h1 className="text-2xl font-semibold tracking-tight">Slack</h1>
          <p className="text-sm text-gray-11">
            {t(
              'Ask Chat about past Slack messages, or ask VirtuosoBuild inside Slack.',
            )}
          </p>
        </div>
        {signIn.isError && (
          <p role="alert" className="text-sm text-danger-11">
            {slackUtils.problemText(signIn.error)}
          </p>
        )}
        <SettingsPanel flush>
          <SettingsRow
            media={<SlackLogo />}
            title={t('Your Slack')}
            description={
              me === null
                ? t(
                    'Lets you search the messages you can already see in Slack. We keep no copy.',
                  )
                : t(
                    'Connected to {name}. You can search the messages you see there. We keep no copy.',
                    { name: me.teamName },
                  )
            }
          >
            {me === null ? (
              <Button loading={isStarting('me')} onClick={() => start('me')}>
                {t('Connect my Slack')}
              </Button>
            ) : (
              <DisconnectButton
                kind="me"
                label={t('Disconnect your Slack')}
                message={t(
                  'You can’t search Slack anymore, and VirtuosoBuild won’t know you in Slack.',
                )}
              />
            )}
          </SettingsRow>
          <SettingsRow
            media={<SlackLogo />}
            title={t('VirtuosoBuild in Slack')}
            description={workspaceText(status)}
          >
            {workspace === null && canManage && (
              <Button
                variant={me === null ? 'outline' : 'default'}
                loading={isStarting('workspace')}
                onClick={() => start('workspace')}
              >
                {t('Add to Slack')}
              </Button>
            )}
            {workspace !== null && canManage && (
              <DisconnectButton
                kind="workspace"
                label={t('Disconnect the workspace')}
                message={t(
                  'VirtuosoBuild stops answering in Slack for everyone in this team.',
                )}
              />
            )}
          </SettingsRow>
        </SettingsPanel>
        {workspace !== null && !canReply && (
          <p className="text-sm text-gray-11">
            {t(
              'VirtuosoBuild can’t answer in Slack yet. The server operator still has to finish the Slack setup.',
            )}
          </p>
        )}
        {workspace !== null && canReply && <HowTo />}
      </div>
    </div>
  );
}

function HowTo() {
  const steps = [
    t('In a channel, type /invite @VirtuosoBuild once.'),
    t(
      'Then write @VirtuosoBuild and your question. The answer comes in the thread, where everyone in the channel can read it.',
    ),
    t(
      'For anything private, send VirtuosoBuild a direct message. Your own logins and private channels work only there.',
    ),
    t('When it needs a yes, press Approve or Decline. Only you can press it.'),
  ];
  return (
    <section className="flex flex-col gap-2 text-sm">
      <h2 className="font-medium">{t('How to use it')}</h2>
      <ul className="flex list-disc flex-col gap-1.5 pl-5 text-gray-11">
        {steps.map((step) => (
          <li key={step}>{step}</li>
        ))}
      </ul>
    </section>
  );
}

function DisconnectButton({
  kind,
  label,
  message,
}: {
  kind: SlackSignInKind;
  label: string;
  message: string;
}) {
  const disconnect = vbSlackHooks.useDisconnect();
  return (
    <ConfirmationDeleteDialog
      title={label}
      message={message}
      entityName="Slack"
      buttonText={t('Disconnect')}
      mutationFn={async () => {
        await disconnect.mutateAsync(kind);
      }}
    >
      <Button variant="outline" size="sm" aria-label={label}>
        {t('Disconnect')}
      </Button>
    </ConfirmationDeleteDialog>
  );
}

function SlackLogo() {
  return <img src="/app-logos/slack.svg" alt="" className="size-8 p-1" />;
}

function workspaceText({ workspace, canManage }: SlackStatus): string {
  if (workspace === null) {
    return canManage
      ? t('Lets your team ask @VirtuosoBuild in channels and direct messages.')
      : t('A team admin can add this for everyone.');
  }
  return workspace.connectedBy === null
    ? t('Added to {name}.', { name: workspace.teamName })
    : t('Added to {name} by {person}.', {
        name: workspace.teamName,
        person: workspace.connectedBy,
      });
}
