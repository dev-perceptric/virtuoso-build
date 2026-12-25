import { t } from 'i18next';
import { Search } from 'lucide-react';
import { FormEvent, useState } from 'react';

import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Skeleton } from '@/components/ui/skeleton';

import { PassageRequest, vbLibraryHooks } from './library-api';
import { PassageSheet } from './passage-sheet';

export function FindBox() {
  const [text, setText] = useState('');
  const [query, setQuery] = useState('');
  const [opened, setOpened] = useState<PassageRequest | null>(null);
  const { data, isError, isFetching, refetch } = vbLibraryHooks.useFind(query);

  const submit = (event: FormEvent) => {
    event.preventDefault();
    const next = text.trim();
    if (next === query) {
      refetch().catch(() => undefined);
      return;
    }
    setQuery(next);
  };

  return (
    <section
      aria-label={t('Check what it finds')}
      className="flex flex-col gap-3 rounded-lg border p-4"
    >
      <h2 className="text-sm font-medium">{t('Check what it finds')}</h2>
      <form className="flex gap-2" onSubmit={submit}>
        <Input
          value={text}
          maxLength={500}
          onChange={(event) => setText(event.target.value)}
          placeholder={t('Try “refund policy”')}
          aria-label={t('What to look for')}
        />
        <Button
          type="submit"
          variant="outline"
          disabled={text.trim().length === 0 || isFetching}
        >
          <Search className="size-4" />
          {t('Search')}
        </Button>
      </form>
      {query.length === 0 ? null : isFetching ? (
        <Skeleton className="h-20" />
      ) : isError ? (
        <p role="alert" className="text-sm text-danger-11">
          {t('The search did not work. Try again.')}
        </p>
      ) : data === undefined || data.length === 0 ? (
        <p role="status" className="text-sm text-gray-11">
          {t(
            'No good match. Chat would say it doesn’t know, instead of guessing.',
          )}
        </p>
      ) : (
        <ul className="flex flex-col divide-y">
          {data.slice(0, MAX_SHOWN).map((match) => (
            <li key={match.pieceId}>
              <button
                type="button"
                className="flex w-full flex-col gap-0.5 rounded-md px-2 py-2.5 text-left hover:bg-gray-3"
                onClick={() =>
                  setOpened({
                    documentId: match.documentId,
                    pieceId: match.pieceId,
                  })
                }
              >
                <span className="text-sm font-medium">{match.title}</span>
                <span className="line-clamp-2 text-sm text-gray-11">
                  {match.text}
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
      <PassageSheet request={opened} onClose={() => setOpened(null)} />
    </section>
  );
}

const MAX_SHOWN = 5;
