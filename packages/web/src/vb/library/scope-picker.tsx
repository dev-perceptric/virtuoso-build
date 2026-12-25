import { t } from 'i18next';
import { useId } from 'react';

import { Label } from '@/components/ui/label';
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group';
import { projectCollectionUtils, getProjectName } from '@/features/projects';
import { useIsPlatformPrivileged } from '@/hooks/authorization-hooks';

import { LibraryScope } from './library-api';
import { libraryUtils } from './library-utils';

export function ScopePicker({
  value,
  onChange,
  disabled = false,
}: {
  value: LibraryScope;
  onChange: (scope: LibraryScope) => void;
  disabled?: boolean;
}) {
  const id = useId();
  const { project } = projectCollectionUtils.useCurrentProject();
  const mayShare = useIsPlatformPrivileged();
  return (
    <div className="flex flex-col gap-2">
      <Label id={id}>{t('Who can search it?')}</Label>
      <RadioGroup
        aria-labelledby={id}
        value={value}
        disabled={disabled}
        onValueChange={(scope) =>
          onChange(scope === 'company' ? 'company' : 'team')
        }
      >
        {SCOPES.map((scope) => (
          <div key={scope} className="flex items-center gap-2">
            <RadioGroupItem
              id={`${id}-${scope}`}
              value={scope}
              disabled={disabled || (scope === 'company' && !mayShare)}
            />
            <Label htmlFor={`${id}-${scope}`} className="font-normal">
              {libraryUtils.scopeText({
                scope,
                projectName: getProjectName(project),
              })}
            </Label>
          </div>
        ))}
      </RadioGroup>
      <p className="text-xs text-gray-11">
        {mayShare
          ? t('They’ll be able to read everything it contains.')
          : t('Only admins can share a source with the whole company.')}
      </p>
    </div>
  );
}

const SCOPES: LibraryScope[] = ['team', 'company'];
