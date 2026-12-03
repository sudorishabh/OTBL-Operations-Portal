import React from "react";

// The profile's sections share one frame: an icon, a title with a line
// under it, an optional action on the right, then the content.
export const ProfileCard = ({
  Icon,
  title,
  description,
  action,
  children,
  className,
}: {
  Icon: React.ElementType;
  title: string;
  description?: string;
  action?: React.ReactNode;
  children: React.ReactNode;
  className?: string;
}) => (
  <section
    className={`flex flex-col rounded-xl border border-gray-200 bg-white shadow-sm ${className ?? ""}`}>
    <header className='flex items-start justify-between gap-4 border-b border-gray-100 px-4 py-4 sm:px-5'>
      <div className='flex min-w-0 items-start gap-3'>
        <span className='flex size-9 shrink-0 items-center justify-center rounded-lg bg-cyan-800 text-white shadow-sm'>
          <Icon className='size-4' />
        </span>
        <div className='min-w-0'>
          <h2 className='text-sm font-semibold text-cyan-950'>{title}</h2>
          {description && (
            <p className='mt-0.5 text-xs text-gray-500'>{description}</p>
          )}
        </div>
      </div>
      {action}
    </header>
    <div className='flex-1 px-4 py-4 sm:px-5'>{children}</div>
  </section>
);
