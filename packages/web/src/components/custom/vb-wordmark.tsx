import { t } from 'i18next';

import { cn } from '@/lib/utils';

const VbWordmark = ({ className }: { className?: string }) => (
  <svg
    className={cn('h-full w-auto text-gray-12', className)}
    viewBox="0 0 168 28"
    fill="none"
    role="img"
    aria-label={t('logo')}
    xmlns="http://www.w3.org/2000/svg"
  >
    <rect y="3" width="22" height="22" rx="5" fill="currentColor" />
    <path d="M5 9h3.2l2.8 8 2.8-8H17l-4.6 11H9.6z" className="fill-gray-1" />
    <text
      x="30"
      y="20"
      fill="currentColor"
      fontFamily="'Inter Tight', Inter, system-ui, sans-serif"
      fontSize="16"
      fontWeight="600"
      letterSpacing="-0.3"
    >
      VirtuosoBuild
    </text>
  </svg>
);
VbWordmark.displayName = 'VbWordmark';
export { VbWordmark };
