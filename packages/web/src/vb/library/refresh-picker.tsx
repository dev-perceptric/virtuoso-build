import { t } from 'i18next';

import { Label } from '@/components/ui/label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';

import { LibraryRefresh } from './library-api';
import { libraryUtils } from './library-utils';

export function RefreshPicker({
  value,
  onChange,
  disabled = false,
}: {
  value: LibraryRefresh;
  onChange: (refresh: LibraryRefresh) => void;
  disabled?: boolean;
}) {
  return (
    <div className="flex flex-col gap-2">
      <Label>{t('Check for changes')}</Label>
      <Select
        value={value}
        disabled={disabled}
        onValueChange={(picked) =>
          onChange(REFRESHES.find((refresh) => refresh === picked) ?? value)
        }
      >
        <SelectTrigger className="w-48" aria-label={t('Check for changes')}>
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {REFRESHES.map((refresh) => (
            <SelectItem key={refresh} value={refresh}>
              {libraryUtils.refreshText(refresh)}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  );
}

const REFRESHES: LibraryRefresh[] = ['daily', 'weekly', 'never'];
