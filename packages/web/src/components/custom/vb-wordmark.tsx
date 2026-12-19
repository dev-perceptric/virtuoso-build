import { t } from 'i18next';
import { useId } from 'react';

import { cn } from '@/lib/utils';

const VbMark = ({ className }: { className?: string }) => {
  const id = useId();
  return (
    <svg
      className={className}
      viewBox="0 0 24 24"
      aria-hidden="true"
      xmlns="http://www.w3.org/2000/svg"
    >
      <defs>
        <linearGradient
          id={id}
          gradientUnits="userSpaceOnUse"
          x1="3"
          y1="19"
          x2="21"
          y2="7"
        >
          <stop offset="0" stopColor="#a8bdff" />
          <stop offset=".55" stopColor="#5b82f2" />
          <stop offset="1" stopColor="#1243d6" />
        </linearGradient>
      </defs>
      <path
        d="M6.063 6.963 L22.200 2.583 L22.200 5.526 L6.063 9.906 ZM6.063 8.434 L7.991 7.911 L7.991 18.322 L6.063 18.322 ZM13.167 6.506 L15.096 5.983 L15.096 16.394 L13.167 16.394 ZM20.272 4.578 L22.200 4.054 L22.200 14.465 L20.272 14.465 ZM1.800 18.322 A3.096 3.096 0 1 1 7.991 18.322 A3.096 3.096 0 1 1 1.800 18.322 ZM8.904 16.394 A3.096 3.096 0 1 1 15.096 16.394 A3.096 3.096 0 1 1 8.904 16.394 ZM16.009 14.465 A3.096 3.096 0 1 1 22.200 14.465 A3.096 3.096 0 1 1 16.009 14.465 ZM3.728 18.322 A1.167 1.167 0 1 0 6.063 18.322 A1.167 1.167 0 1 0 3.728 18.322 ZM10.833 16.394 A1.167 1.167 0 1 0 13.167 16.394 A1.167 1.167 0 1 0 10.833 16.394 Z"
        fill={`url(#${id})`}
      />
    </svg>
  );
};
VbMark.displayName = 'VbMark';

const VbBrandName = ({ className }: { className?: string }) => (
  <span className={cn('font-semibold tracking-tight', className)}>
    Virtuoso
    <span className="bg-gradient-to-r from-[#4f7cf5] to-[#1243d6] bg-clip-text text-transparent dark:from-[#9db5ff] dark:to-[#5f87ff]">
      Build
    </span>
  </span>
);
VbBrandName.displayName = 'VbBrandName';

const VbWordmark = ({ className }: { className?: string }) => (
  <div
    className={cn(
      'flex h-full items-center gap-[0.35em] text-[1.6rem] text-gray-12',
      className,
    )}
    role="img"
    aria-label={t('logo')}
  >
    <VbMark className="size-[1.2em] shrink-0" />
    <VbBrandName className="leading-none" />
  </div>
);
VbWordmark.displayName = 'VbWordmark';
export { VbBrandName, VbMark, VbWordmark };
