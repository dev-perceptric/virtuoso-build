import { cn } from '@/lib/utils';

type ShowPoweredByProps = {
  show: boolean;
  position?: 'sticky' | 'absolute' | 'static';
};
const ShowPoweredBy = ({ show, position = 'sticky' }: ShowPoweredByProps) => {
  if (!show) {
    return null;
  }
  return (
    <div
      data-powered-by-branding="true"
      className={cn('bottom-0 right-3 pointer-events-none z-40', position, {
        'h-0 mr-5': position === 'sticky',
      })}
    >
      <div
        className={cn(
          'justify-end text-gray-11 text-sm items-center flex gap-1 transition group ',
          {
            '-translate-y-full': position === 'sticky',
            'justify-center': position === 'static',
          },
        )}
      >
        <div className=" text-sm transition">Built with</div>
        <div className="justify-center flex items-center gap-1">
          <svg
            width={15}
            height={15}
            xmlns="http://www.w3.org/2000/svg"
            viewBox="0 0 22 22"
            className="transition fill-gray-11/70"
          >
            <path d="M5 6h3.2l2.8 8 2.8-8H17l-4.6 11H9.6z" />
          </svg>
          <div className="font-semibold">VirtuosoBuild</div>
        </div>
      </div>
    </div>
  );
};

ShowPoweredBy.displayName = 'ShowPoweredBy';
export { ShowPoweredBy };
