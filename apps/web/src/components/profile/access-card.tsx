import React from "react";
import { Check, ShieldCheck, X } from "lucide-react";
import { ProfileCard } from "./profile-card";
import { ROLE_ACCESS, roleLabel } from "./profile-format";

// What your role lets you do, and what it leaves to others.
export const AccessCard = ({ role }: { role: string }) => {
  const access = ROLE_ACCESS[role];
  if (!access) return null;

  return (
    <ProfileCard
      Icon={ShieldCheck}
      title='Your access'
      description={`${roleLabel(role)}: ${access.summary}`}>
      <div className='grid gap-4 md:grid-cols-2'>
        <div>
          <p className='mb-2 text-[10px] font-semibold uppercase tracking-wider text-gray-500'>
            You can
          </p>
          <ul className='space-y-2'>
            {access.can.map((item) => (
              <li
                key={item}
                className='flex items-start gap-2 text-sm text-gray-700'>
                <span className='mt-0.5 flex size-4 shrink-0 items-center justify-center rounded-full bg-emerald-100 text-emerald-700'>
                  <Check className='size-3' />
                </span>
                {item}
              </li>
            ))}
          </ul>
        </div>
        {access.cannot.length > 0 && (
          <div>
            <p className='mb-2 text-[10px] font-semibold uppercase tracking-wider text-gray-500'>
              Left to others
            </p>
            <ul className='space-y-2'>
              {access.cannot.map((item) => (
                <li
                  key={item}
                  className='flex items-start gap-2 text-sm text-gray-500'>
                  <span className='mt-0.5 flex size-4 shrink-0 items-center justify-center rounded-full bg-gray-100 text-gray-400'>
                    <X className='size-3' />
                  </span>
                  {item}
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>
    </ProfileCard>
  );
};
