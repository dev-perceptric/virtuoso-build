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
    case 'notion':
      return (
        <img
          src="/app-logos/notion.svg"
          alt=""
          className={cn('shrink-0', className)}
        />
      );
  }
}
