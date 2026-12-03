import React from "react";
import { CalendarDays, Hash, Mail } from "lucide-react";
import { capitalizeEachWord } from "@pkg/utils";
import { cn } from "@/lib/utils";
import {
  formatJoinedAt,
  initialsOf,
  roleLabel,
  timeSince,
} from "./profile-format";

export interface ProfileSummary {
  name: string | null;
  email: string | null;
  code: string | null;
  role: string;
  created_at: Date | string | null;
}

// Role colours, matching the user list's pills.
const ROLE_TONES: Record<string, string> = {
  developer: "bg-violet-100 text-violet-800 ring-violet-200",
  admin: "bg-red-100 text-red-800 ring-red-200",
  office_operator: "bg-cyan-100 text-cyan-900 ring-cyan-200",
  site_operator: "bg-orange-100 text-orange-900 ring-orange-200",
  viewer: "bg-gray-100 text-gray-700 ring-gray-200",
};

const Fact = ({
  Icon,
  label,
  value,
  hint,
}: {
  Icon: React.ElementType;
  label: string;
  value: React.ReactNode;
  hint?: string | null;
}) => (
  <div className='flex min-w-0 items-center gap-3 rounded-lg border border-gray-100 bg-gray-50/70 px-3 py-2.5'>
    <span className='flex size-8 shrink-0 items-center justify-center rounded-md bg-white text-cyan-800 shadow-xs ring-1 ring-gray-200'>
      <Icon className='size-4' />
    </span>
    <div className='min-w-0'>
      <dt className='text-[10px] font-semibold uppercase tracking-wider text-gray-500'>
        {label}
      </dt>
      <dd className='truncate text-sm font-semibold text-cyan-950'>
        {value}
        {hint && (
          <span className='ml-1.5 text-xs font-normal text-gray-500'>
            {hint}
          </span>
        )}
      </dd>
    </div>
  </div>
);

// Who you are at a glance: a banner with your initials, name and email, and
// your role, user code and when you joined.
export const ProfileHero = ({ profile }: { profile: ProfileSummary }) => {
  const name = capitalizeEachWord(profile.name ?? "");
  const since = timeSince(profile.created_at);

  return (
    <section className='overflow-hidden rounded-xl border border-gray-200 bg-white shadow-sm'>
      <div className='relative h-24 overflow-hidden bg-linear-to-r from-cyan-900 via-cyan-800 to-emerald-700 sm:h-28'>
        <div className='absolute -top-16 right-10 size-56 rounded-full bg-white/5' />
        <div className='absolute -bottom-24 right-56 size-56 rounded-full bg-white/5' />
        <div className='absolute -top-10 left-1/3 size-32 rounded-full bg-emerald-400/10' />
      </div>

      <div className='relative flex flex-col gap-5 px-4 pb-5 sm:px-6 lg:flex-row lg:items-end lg:justify-between'>
        <div className='flex min-w-0 items-end gap-4'>
          <div className='-mt-10 flex size-20 shrink-0 items-center justify-center rounded-2xl bg-cyan-800 text-2xl font-bold text-white shadow-md ring-4 ring-white select-none sm:-mt-12 sm:size-24 sm:text-3xl'>
            {initialsOf(profile.name)}
          </div>
          <div className='min-w-0 pb-0.5'>
            <div className='flex flex-wrap items-center gap-2'>
              <h2 className='truncate text-lg font-bold text-cyan-950 sm:text-xl'>
                {name || "—"}
              </h2>
              <span
                className={cn(
                  "rounded-full px-2 py-0.5 text-[11px] font-semibold ring-1",
                  ROLE_TONES[profile.role] ?? ROLE_TONES.viewer,
                )}>
                {roleLabel(profile.role)}
              </span>
            </div>
            <p className='mt-0.5 flex items-center gap-1.5 truncate text-sm text-gray-500'>
              <Mail className='size-3.5 shrink-0' />
              <span className='truncate'>{profile.email}</span>
            </p>
          </div>
        </div>

        <dl className='grid gap-2 sm:grid-cols-2 lg:min-w-[26rem]'>
          <Fact
            Icon={Hash}
            label='User code'
            value={profile.code ?? "—"}
          />
          <Fact
            Icon={CalendarDays}
            label='Member since'
            value={formatJoinedAt(profile.created_at)}
            hint={since}
          />
        </dl>
      </div>
    </section>
  );
};
