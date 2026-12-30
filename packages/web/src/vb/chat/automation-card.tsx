import { t } from 'i18next';
import { Check, ExternalLink, Workflow } from 'lucide-react';
import { ReactNode } from 'react';
import { Link } from 'react-router-dom';

import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { PieceIconWithPieceName } from '@/features/pieces/components/piece-icon-from-name';
import { authenticationSession } from '@/lib/authentication-session';
import { cn } from '@/lib/utils';

import { AppLoginPicker } from './app-login-picker';
import { ChatAutomation, vbChatCardsHooks } from './chat-cards-api';

export function AutomationCard({
  flowId,
  name,
  canAsk,
  onAsk,
}: {
  flowId: string;
  name: string;
  canAsk: boolean;
  onAsk: (text: string) => void;
}) {
  const { data: automation, isError } = vbChatCardsHooks.useAutomation(flowId);
  if (isError) {
    return (
      <p className="text-sm text-gray-11">
        {t('“{name}” is gone, or you can not open it.', { name })}
      </p>
    );
  }
  return automation === undefined ? (
    <Skeleton className="h-48 rounded-xl" />
  ) : (
    <OpenAutomationCard automation={automation} canAsk={canAsk} onAsk={onAsk} />
  );
}

function OpenAutomationCard({
  automation,
  canAsk,
  onAsk,
}: {
  automation: ChatAutomation;
  canAsk: boolean;
  onAsk: (text: string) => void;
}) {
  const { id, name, steps, missingApps, isReady } = automation;
  const connect = vbChatCardsHooks.useConnect(id);
  const power = vbChatCardsHooks.useSwitch(id);
  const test = vbChatCardsHooks.useTest(id);
  const state = stateOf(automation);
  const editorPath = authenticationSession.appendProjectRoutePrefix(
    `/flows/${id}`,
  );
  const isLive = automation.isOn && !automation.hasChanges;

  return (
    <section
      aria-label={name}
      className="flex flex-col overflow-hidden rounded-xl border bg-gray-1"
    >
      <header className="flex items-center gap-3 px-4 py-3.5">
        <Workflow className="size-5 shrink-0 text-gray-11" />
        <h3 className="min-w-0 flex-1 truncate text-sm font-semibold">
          {name}
        </h3>
        <span
          className={cn(
            'shrink-0 rounded-full px-2 py-0.5 text-xs font-medium',
            state.color,
          )}
        >
          {state.text}
        </span>
      </header>
      <ol className="flex max-h-96 flex-col overflow-y-auto border-t py-2">
        {steps.map((step) => (
          <li key={step.name} className="flex items-center gap-3 px-4 py-2">
            {step.pieceName === null ? (
              <Workflow className="size-5 shrink-0 text-gray-11" />
            ) : (
              <PieceIconWithPieceName
                pieceName={step.pieceName}
                size="sm"
                border={false}
                showTooltip={false}
              />
            )}
            <div className="flex min-w-0 flex-1 flex-col">
              <span className="truncate text-sm">{step.label}</span>
              {step.appName !== null && (
                <span className="text-xs text-gray-11">{step.appName}</span>
              )}
            </div>
            {step.needs === null ? (
              <Check
                className="size-4 shrink-0 text-success-11"
                aria-label={t('Ready')}
              />
            ) : (
              <span className="max-w-1/2 shrink-0 text-right text-xs text-warning-11">
                {step.needs === 'connection'
                  ? t('Needs a login')
                  : step.problem ?? t('Needs a detail')}
              </span>
            )}
          </li>
        ))}
      </ol>
      {missingApps.length > 0 && (
        <div className="divide-y border-t">
          {missingApps.map(({ pieceName, appName }) => (
            <AppLoginPicker
              key={pieceName}
              pieceName={pieceName}
              appName={appName}
              why={t('This automation needs it to run.')}
              disabled={connect.isPending}
              onPick={({ externalId }) =>
                connect.mutate({ pieceName, externalId })
              }
            />
          ))}
        </div>
      )}
      <TestResult
        test={test}
        canAsk={canAsk}
        onFix={(failedStep) =>
          onAsk(
            failedStep === null
              ? t('The test of “{name}” did not work. Please fix it.', { name })
              : t('The test of “{name}” stopped at “{step}”. Please fix it.', {
                  name,
                  step: failedStep,
                }),
          )
        }
      />
      {(connect.isError || power.isError) && (
        <Row>
          <p className="text-sm text-danger-11" role="alert">
            {t('That did not go through. Please try again.')}
          </p>
        </Row>
      )}
      <footer className="flex flex-wrap items-center gap-2 border-t px-4 py-3">
        {isReady && !isLive && automation.testBy === 'run' && (
          <p className="basis-full text-xs text-gray-11">
            {t('A test runs every step for real, so messages do go out.')}
          </p>
        )}
        <Button variant="ghost" size="sm" className="mr-auto" asChild>
          <Link to={editorPath}>{t('Open')}</Link>
        </Button>
        {isReady && (
          <TestButton
            automation={automation}
            editorPath={editorPath}
            isRunning={test.isRunning}
            onTest={test.start}
          />
        )}
        {!isReady && missingApps.length === 0 && (
          <Button
            size="sm"
            disabled={!canAsk}
            onClick={() => onAsk(t('Help me finish “{name}”.', { name }))}
          >
            {t('Finish setup')}
          </Button>
        )}
        {isLive ? (
          <Button
            variant="outline"
            size="sm"
            loading={power.isPending}
            onClick={() => power.mutate('off')}
          >
            {t('Turn off')}
          </Button>
        ) : (
          isReady && (
            <Button
              size="sm"
              loading={power.isPending}
              onClick={() => power.mutate('publish')}
            >
              {automation.isOn ? t('Use the changes') : t('Turn on')}
            </Button>
          )
        )}
      </footer>
    </section>
  );
}

function TestButton({
  automation,
  editorPath,
  isRunning,
  onTest,
}: {
  automation: ChatAutomation;
  editorPath: string;
  isRunning: boolean;
  onTest: () => void;
}) {
  switch (automation.testBy) {
    case 'run':
      return (
        <Button
          variant="outline"
          size="sm"
          loading={isRunning}
          onClick={onTest}
        >
          {t('Test')}
        </Button>
      );
    case 'form':
      return (
        <Button variant="outline" size="sm" className="gap-1.5" asChild>
          <a
            href={`/forms/${automation.id}?useDraft=true`}
            target="_blank"
            rel="noreferrer"
          >
            {t('Try the form')}
            <ExternalLink className="size-3.5" />
          </a>
        </Button>
      );
    case 'editor':
      return (
        <Button variant="outline" size="sm" asChild>
          <Link to={editorPath}>{t('Test with a real event')}</Link>
        </Button>
      );
  }
}

function TestResult({
  test,
  canAsk,
  onFix,
}: {
  test: ReturnType<typeof vbChatCardsHooks.useTest>;
  canAsk: boolean;
  onFix: (failedStep: string | null) => void;
}): ReactNode {
  if (test.isRunning) {
    return (
      <Row>
        <p className="animate-pulse text-sm text-gray-11" role="status">
          {t('Testing…')}
        </p>
      </Row>
    );
  }
  if (test.result === null) {
    return test.hasProblem ? (
      <Row>
        <p className="text-sm text-danger-11" role="alert">
          {t('The test could not start. Please try again.')}
        </p>
      </Row>
    ) : null;
  }
  const { worked, failedStep, runId } = test.result;
  return (
    <Row>
      <p
        role="status"
        className={cn(
          'min-w-0 flex-1 text-sm',
          worked ? 'text-success-11' : 'text-danger-11',
        )}
      >
        {worked
          ? t('The test worked. Every step ran.')
          : failedStep === null
          ? t('The test did not work.')
          : t('The test stopped at “{step}”.', { step: failedStep })}
      </p>
      <Button variant="ghost" size="sm" asChild>
        <Link
          to={authenticationSession.appendProjectRoutePrefix(`/runs/${runId}`)}
        >
          {t('See the run')}
        </Link>
      </Button>
      {!worked && (
        <Button size="sm" disabled={!canAsk} onClick={() => onFix(failedStep)}>
          {t('Fix it for me')}
        </Button>
      )}
    </Row>
  );
}

function Row({ children }: { children: ReactNode }) {
  return (
    <div className="flex flex-wrap items-center gap-2 border-t px-4 py-3">
      {children}
    </div>
  );
}

function stateOf({ isOn, hasChanges, isReady }: ChatAutomation): {
  text: string;
  color: string;
} {
  if (!isReady) {
    return { text: t('Almost ready'), color: 'bg-warning-3 text-warning-11' };
  }
  if (isOn) {
    return hasChanges
      ? { text: t('Has changes'), color: 'bg-warning-3 text-warning-11' }
      : { text: t('On'), color: 'bg-success-3 text-success-11' };
  }
  return { text: t('Ready, still off'), color: 'bg-gray-3 text-gray-11' };
}
