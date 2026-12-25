import { FileText, Globe } from 'lucide-react';

import { cn } from '@/lib/utils';

import type { LibraryKind } from './library-api';

export function SourceIcon({
  kind,
  className,
}: {
  kind: LibraryKind;
  className?: string;
}) {
  switch (kind) {
    case 'website':
      return <Globe className={cn('shrink-0 text-gray-11', className)} />;
    case 'files':
      return <FileText className={cn('shrink-0 text-gray-11', className)} />;
    case 'github':
      return (
        <img
          src="/app-logos/github.svg"
          alt=""
          className={cn('shrink-0 dark:invert', className)}
        />
      );
    case 'confluence':
    case 'notion':
      return (
        <img
          src={`/app-logos/${kind}.svg`}
          alt=""
          className={cn('shrink-0', className)}
        />
      );
  }
}
