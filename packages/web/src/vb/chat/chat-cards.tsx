import { t } from 'i18next';
import { Check } from 'lucide-react';
import { ReactNode, useState } from 'react';

import { AppLoginPicker } from './app-login-picker';
import { AutomationCard } from './automation-card';
import { ChatCard } from './chat-api';
import { QuestionsCard } from './questions-card';

export function ChatCards({
  cards,
  isMine,
  isOpen,
  isBusy,
  onAsk,
}: {
  cards: ChatCard[];
  isMine: boolean;
  isOpen: boolean;
  isBusy: boolean;
  onAsk: (text: string) => void;
}) {
  const [picked, setPicked] = useState<Record<string, string>>({});
  const apps = cards.filter((card) => card.type === 'connect');
  const hasQuestions = cards.some((card) => card.type === 'questions');
  const canAnswer = isMine && isOpen;

  const loginsText = (logins: Record<string, string>) =>
    apps
      .filter(({ pieceName }) => logins[pieceName] !== undefined)
      .map(({ pieceName, appName }) =>
        t('Use the {app} login “{name}”.', {
          app: appName,
          name: logins[pieceName],
        }),
      )
      .join('\n');

  const onLogin = ({
    pieceName,
    name,
  }: {
    pieceName: string;
    name: string;
  }) => {
    const next = { ...picked, [pieceName]: name };
    setPicked(next);
    const isLast = apps.every((app) => next[app.pieceName] !== undefined);
    if (isLast && !hasQuestions) {
      onAsk(loginsText(next));
    }
  };

  return (
    <div className="flex flex-col gap-3">
      {cards.map((card) => {
        switch (card.type) {
          case 'automation':
            return (
              <AutomationCard
                key={card.flowId}
                flowId={card.flowId}
                name={card.name}
                canAsk={!isBusy}
                onAsk={onAsk}
              />
            );
          case 'connect':
            return canAnswer && picked[card.pieceName] === undefined ? (
              <Frame
                key={card.pieceName}
                label={t('Connect {app}', { app: card.appName })}
              >
                <AppLoginPicker
                  pieceName={card.pieceName}
                  appName={card.appName}
                  why={card.why}
                  disabled={false}
                  onPick={({ name }) =>
                    onLogin({ pieceName: card.pieceName, name })
                  }
                />
              </Frame>
            ) : (
              <PastCard
                key={card.pieceName}
                isDone={picked[card.pieceName] !== undefined}
              >
                {picked[card.pieceName] === undefined
                  ? t('Asked for a {app} login', { app: card.appName })
                  : t('Using {name}', { name: picked[card.pieceName] })}
              </PastCard>
            );
          case 'questions':
            return canAnswer ? (
              <Frame key="questions" label={t('Questions for you')}>
                <QuestionsCard
                  questions={card.questions}
                  withLogins={apps.length > 0}
                  needsLogin={apps.some(
                    ({ pieceName }) => picked[pieceName] === undefined,
                  )}
                  onAnswer={(text) =>
                    onAsk(
                      [loginsText(picked), text]
                        .filter((part) => part.length > 0)
                        .join('\n'),
                    )
                  }
                />
              </Frame>
            ) : (
              <PastCard key="questions" isDone={false}>
                {card.questions.map(({ question }) => question).join(' ')}
              </PastCard>
            );
        }
      })}
    </div>
  );
}

function Frame({ label, children }: { label: string; children: ReactNode }) {
  return (
    <section
      aria-label={label}
      className="overflow-hidden rounded-xl border bg-gray-1"
    >
      {children}
    </section>
  );
}

function PastCard({
  isDone,
  children,
}: {
  isDone: boolean;
  children: ReactNode;
}) {
  return (
    <p className="flex items-center gap-2 rounded-xl border px-4 py-2.5 text-sm text-gray-11">
      {isDone && <Check className="size-4 shrink-0 text-success-11" />}
      {children}
    </p>
  );
}
