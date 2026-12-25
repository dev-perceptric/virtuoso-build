import { t } from 'i18next';
import { RefreshCw } from 'lucide-react';
import { ReactNode, useState } from 'react';

import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Input } from '@/components/ui/input';

import { libraryUtils } from './library-utils';

export function PickList({
  items,
  picked,
  onChange,
  searchLabel,
  noMatchText,
  children,
}: {
  items: PickItem[];
  picked: Set<string>;
  onChange: (picked: Set<string>) => void;
  searchLabel: string;
  noMatchText: string;
  children?: ReactNode;
}) {
  const [search, setSearch] = useState('');
  const shown = items.filter((item) =>
    `${item.title} ${item.note ?? ''}`
      .toLowerCase()
      .includes(search.trim().toLowerCase()),
  );
  const areAllPicked = shown.every((item) => picked.has(item.id));
  const set = ({ ids, on }: { ids: string[]; on: boolean }) =>
    onChange(
      new Set(
        on
          ? [...picked, ...ids]
          : [...picked].filter((id) => !ids.includes(id)),
      ),
    );
  return (
    <div className="flex min-w-0 flex-col gap-2">
      {items.length > SEARCH_FROM && (
        <Input
          type="search"
          value={search}
          onChange={(event) => setSearch(event.target.value)}
          placeholder={searchLabel}
          aria-label={searchLabel}
        />
      )}
      <div className="flex items-center justify-between gap-2 text-sm text-gray-11">
        <span>
          {t('{count} of {total} picked', {
            count: items.filter((item) => picked.has(item.id)).length,
            total: items.length,
          })}
        </span>
        <Button
          type="button"
          variant="ghost"
          size="sm"
          disabled={shown.length === 0}
          onClick={() =>
            set({ ids: shown.map((item) => item.id), on: !areAllPicked })
          }
        >
          {areAllPicked ? t('Pick none') : t('Pick all')}
        </Button>
      </div>
      <ul className="flex max-h-56 flex-col overflow-y-auto rounded-md border p-1">
        {shown.map((item) => (
          <li key={item.id}>
            <label className="flex cursor-pointer items-center gap-2.5 rounded-md px-2 py-1.5 text-sm hover:bg-gray-3">
              <Checkbox
                checked={picked.has(item.id)}
                onCheckedChange={(on) =>
                  set({ ids: [item.id], on: on === true })
                }
              />
              <span className="min-w-0 flex-1 truncate">{item.title}</span>
              {item.note !== undefined && (
                <span className="shrink-0 text-xs text-gray-11">
                  {item.note}
                </span>
              )}
            </label>
          </li>
        ))}
        {shown.length === 0 && (
          <li className="px-2 py-1.5 text-sm text-gray-11">{noMatchText}</li>
        )}
      </ul>
      {children}
    </div>
  );
}

export function LookAgain({
  onClick,
  isLoading = false,
}: {
  onClick: () => void;
  isLoading?: boolean;
}) {
  return (
    <Button
      type="button"
      variant="outline"
      size="sm"
      loading={isLoading}
      onClick={onClick}
    >
      <RefreshCw className="size-3.5" />
      {t('Look again')}
    </Button>
  );
}

export function Problem({ error }: { error: Error }) {
  return (
    <p role="alert" className="text-sm text-danger-11">
      {libraryUtils.problemText(libraryUtils.codeOf(error))}
    </p>
  );
}

const SEARCH_FROM = 8;

type PickItem = { id: string; title: string; note?: string };
