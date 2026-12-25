import { Permission } from '@activepieces/core-utils';
import { MarkdownVariant } from '@activepieces/shared';
import { t } from 'i18next';
import { Plus } from 'lucide-react';
import { MouseEvent, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';

import { ApMarkdown } from '@/components/custom/markdown';
import { Button } from '@/components/ui/button';
import { useAuthorization } from '@/hooks/authorization-hooks';

import { LibraryCitation } from '../library/library-api';
import { libraryUtils } from '../library/library-utils';
import { PassageSheet } from '../library/passage-sheet';

import { ChatMessage } from './chat-api';

export function ChatSources({ message }: { message: ChatMessage }) {
  const [opened, setOpened] = useState<LibraryCitation | null>(null);
  const { checkAccess } = useAuthorization();
  const { sources, text } = message;
  const markdown = useMemo(
    () =>
      sources.length === 0
        ? text
        : libraryUtils.withCitationLinks({
            text,
            numbers: sources.map((source) => source.number),
          }),
    [text, sources],
  );

  const onClick = (event: MouseEvent) => {
    const number = libraryUtils.citationNumber(event.target);
    const source = sources.find((candidate) => candidate.number === number);
    if (source !== undefined) {
      event.preventDefault();
      setOpened(source);
    }
  };

  return (
    <>
      <div onClickCapture={onClick} className={CITATION_CLASS}>
        <ApMarkdown markdown={markdown} variant={MarkdownVariant.BORDERLESS} />
      </div>
      {sources.length > 0 && (
        <ul aria-label={t('Sources')} className="flex flex-wrap gap-1.5">
          {sources.map((source) => (
            <li key={source.number}>
              <Button
                variant="outline"
                size="sm"
                className="h-7 max-w-64 gap-1.5 px-2 font-normal"
                onClick={() => setOpened(source)}
              >
                <span className="text-accent-11">{source.number}</span>
                <span className="truncate">{source.title}</span>
              </Button>
            </li>
          ))}
        </ul>
      )}
      {message.foundNothing && checkAccess(Permission.WRITE_KNOWLEDGE_BASE) && (
        <Button asChild variant="outline" size="sm" className="w-fit">
          <Link to="/knowledge?add">
            <Plus className="size-4" />
            {t('Add a source')}
          </Link>
        </Button>
      )}
      <PassageSheet request={opened} onClose={() => setOpened(null)} />
    </>
  );
}

const CITATION_CLASS =
  "[&_a[href^='#source-']]:inline-flex [&_a[href^='#source-']]:min-w-5 [&_a[href^='#source-']]:justify-center [&_a[href^='#source-']]:rounded [&_a[href^='#source-']]:bg-accent-3 [&_a[href^='#source-']]:px-1 [&_a[href^='#source-']]:text-xs [&_a[href^='#source-']]:no-underline";
