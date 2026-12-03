import React from "react";
import { LockKeyhole, ShieldCheck, UserRound } from "lucide-react";
import { Skeleton } from "@/components/ui/skeleton";
import { ProfileCard } from "@/components/profile/profile-card";
import { SkeletonRegion, TextLine } from "../parts";

const FieldSkeleton = ({ label, value }: { label: string; value: string }) => (
  <div className='flex items-start gap-3 rounded-lg border border-gray-100 bg-gray-50/60 p-3.5'>
    <Skeleton className='size-9 shrink-0 rounded-lg' />
    <div className='min-w-0 flex-1'>
      <p className='text-[10px] font-semibold uppercase tracking-wider text-gray-500'>
        {label}
      </p>
      <TextLine
        line='mt-0.5 h-5'
        className={`h-3.5 ${value}`}
      />
    </div>
  </div>
);

// The profile page while the account loads, laid out like the page: the
// banner, your details and access, and the password form.
const ProfileSkeleton = () => (
  <SkeletonRegion
    label='Loading your profile'
    className='mt-6 flex flex-col gap-4'>
    <section className='overflow-hidden rounded-xl border border-gray-200 bg-white shadow-sm'>
      <div className='h-24 bg-linear-to-r from-cyan-900 via-cyan-800 to-emerald-700 sm:h-28' />
      <div className='relative flex flex-col gap-5 px-4 pb-5 sm:px-6 lg:flex-row lg:items-end lg:justify-between'>
        <div className='flex items-end gap-4'>
          <Skeleton className='-mt-10 size-20 shrink-0 rounded-2xl ring-4 ring-white sm:-mt-12 sm:size-24' />
          <div className='space-y-2 pb-0.5'>
            <Skeleton className='h-5 w-44' />
            <Skeleton className='h-4 w-56' />
          </div>
        </div>
        <div className='grid gap-2 sm:grid-cols-2 lg:min-w-[26rem]'>
          {[0, 1].map((index) => (
            <Skeleton
              key={index}
              className='h-[3.25rem] rounded-lg'
            />
          ))}
        </div>
      </div>
    </section>

    <div className='grid items-start gap-4 xl:grid-cols-5'>
      <div className='flex flex-col gap-4 xl:col-span-3'>
        <ProfileCard
          Icon={UserRound}
          title='Personal information'
          description='Your name, email and contact number as people in OTBL see them.'
          action={<Skeleton className='h-8 w-16 shrink-0' />}>
          <div className='grid gap-3 sm:grid-cols-2'>
            <FieldSkeleton
              label='Full name'
              value='w-36'
            />
            <FieldSkeleton
              label='Email'
              value='w-48'
            />
            <FieldSkeleton
              label='Contact number'
              value='w-28'
            />
            <FieldSkeleton
              label='Role'
              value='w-44'
            />
          </div>
        </ProfileCard>
        <ProfileCard
          Icon={ShieldCheck}
          title='Your access'>
          <div className='grid gap-2 md:grid-cols-2'>
            {["w-64", "w-56", "w-60", "w-48"].map((width) => (
              <Skeleton
                key={width}
                className={`h-4 ${width} max-w-full`}
              />
            ))}
          </div>
        </ProfileCard>
      </div>
      <div className='xl:col-span-2'>
        <ProfileCard
          Icon={LockKeyhole}
          title='Change password'
          description="Changing it signs you out on every other device you're signed in on.">
          <div className='space-y-4'>
            {["w-28", "w-24", "w-36"].map((width) => (
              <div
                key={width}
                className='space-y-2'>
                <TextLine
                  line='h-5'
                  className={width}
                />
                <Skeleton className='h-9 w-full' />
              </div>
            ))}
            <Skeleton className='h-20 w-full rounded-lg' />
            <div className='flex justify-end'>
              <Skeleton className='h-8 w-36' />
            </div>
          </div>
        </ProfileCard>
      </div>
    </div>
  </SkeletonRegion>
);

export default ProfileSkeleton;
