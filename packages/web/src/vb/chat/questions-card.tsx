import { t } from 'i18next';
import { Check, Search } from 'lucide-react';
import { useState } from 'react';

import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { cn } from '@/lib/utils';

import { ChatCardQuestion } from './chat-api';

export function QuestionsCard({
  questions,
  withLogins,
  needsLogin,
  onAnswer,
}: {
  questions: ChatCardQuestion[];
  withLogins: boolean;
  needsLogin: boolean;
  onAnswer: (text: string) => void;
}) {
  const [answers, setAnswers] = useState<Answer[]>(() =>
    questions.map(() => ({ picked: [], other: '' })),
  );
  const isOneTap =
    !withLogins &&
    questions.length === 1 &&
    questions[0].options.length > 0 &&
    !questions[0].many;
  const texts = answers.map(textOf);
  const isComplete = texts.every((text) => text.length > 0);

  const change = ({ index, answer }: { index: number; answer: Answer }) =>
    setAnswers((before) =>
      before.map((known, at) => (at === index ? answer : known)),
    );

  const pick = ({ index, label }: { index: number; label: string }) => {
    if (isOneTap) {
      onAnswer(label);
      return;
    }
    const { picked, other } = answers[index];
    if (questions[index].many) {
      change({
        index,
        answer: {
          other,
          picked: picked.includes(label)
            ? picked.filter((known) => known !== label)
            : [...picked, label],
        },
      });
      return;
    }
    change({ index, answer: { picked: [label], other: '' } });
  };

  const send = () => {
    if (needsLogin || !isComplete) {
      return;
    }
    onAnswer(
      questions.length === 1
        ? texts[0]
        : questions
            .map(({ question }, index) => `${question} ${texts[index]}`)
            .join('\n'),
    );
  };

  const needsButton = !isOneTap || questions[0].allowOther;

  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        send();
      }}
    >
      <div className="flex flex-col gap-5 px-4 py-4">
        {questions.map((question, index) => (
          <QuestionField
            key={question.question}
            question={question}
            answer={answers[index]}
            onPick={(label) => pick({ index, label })}
            onType={(other) =>
              change({
                index,
                answer: {
                  other,
                  picked: question.many ? answers[index].picked : [],
                },
              })
            }
          />
        ))}
      </div>
      {needsLogin && isComplete && (
        <p className="px-4 pb-3 text-sm text-gray-11" role="status">
          {t('Pick a login above to continue.')}
        </p>
      )}
      <footer className="flex items-center justify-between gap-2 border-t px-4 py-3">
        <Button
          type="button"
          variant="ghost"
          size="sm"
          disabled={needsLogin}
          onClick={() => onAnswer(t('You choose for me.'))}
        >
          {t('Choose for me')}
        </Button>
        {needsButton && (
          <Button type="submit" size="sm" disabled={needsLogin || !isComplete}>
            {t('Continue')}
          </Button>
        )}
      </footer>
    </form>
  );
}

function QuestionField({
  question,
  answer,
  onPick,
  onType,
}: {
  question: ChatCardQuestion;
  answer: Answer;
  onPick: (label: string) => void;
  onType: (text: string) => void;
}) {
  const [search, setSearch] = useState('');
  const isLong = question.options.length > LONG_LIST;
  const needle = search.trim().toLowerCase();
  const shown = question.options.filter(({ label }) =>
    label.toLowerCase().includes(needle),
  );
  const asRows =
    isLong || question.options.some(({ detail }) => detail !== undefined);
  return (
    <fieldset className="flex min-w-0 flex-col gap-2.5">
      <legend className="mb-2.5 text-sm font-medium">
        {question.question}
      </legend>
      {isLong && (
        <div className="relative">
          <Search className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-gray-9" />
          <Input
            className="pl-9"
            value={search}
            placeholder={t('Search')}
            aria-label={t('Search')}
            onChange={(event) => setSearch(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'Enter') {
                event.preventDefault();
              }
            }}
          />
        </div>
      )}
      {question.options.length > 0 && (
        <div
          className={cn(
            'flex gap-2',
            asRows ? 'max-h-60 flex-col gap-1.5 overflow-y-auto' : 'flex-wrap',
          )}
        >
          {shown.map(({ label, detail }) => {
            const isPicked = answer.picked.includes(label);
            return (
              <Button
                key={label}
                type="button"
                variant="outline"
                size="sm"
                aria-pressed={isPicked}
                className={cn(
                  'h-auto min-h-9 max-w-full gap-2 whitespace-normal py-1.5 text-left font-normal',
                  asRows && 'w-full shrink-0 justify-start',
                  isPicked && 'border-accent-9 bg-accent-3',
                )}
                onClick={() => onPick(label)}
              >
                {isPicked && <Check className="size-4 shrink-0" />}
                <span className="flex min-w-0 flex-col">
                  <span>{label}</span>
                  {detail !== undefined && (
                    <span className="text-xs text-gray-11">{detail}</span>
                  )}
                </span>
              </Button>
            );
          })}
          {shown.length === 0 && (
            <p className="text-sm text-gray-11">{t('No matches')}</p>
          )}
        </div>
      )}
      {question.allowOther && (
        <Input
          value={answer.other}
          aria-label={question.question}
          placeholder={
            question.options.length === 0
              ? t('Type your answer')
              : t('Or type your own')
          }
          onChange={(event) => onType(event.target.value)}
        />
      )}
    </fieldset>
  );
}

function textOf({ picked, other }: Answer): string {
  return [...picked, other.trim()].filter((text) => text.length > 0).join(', ');
}

const LONG_LIST = 8;

type Answer = { picked: string[]; other: string };
