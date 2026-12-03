"use client";

import { PageWrapper } from "@/components/wrapper/page-wrapper";
import { sectionTrail } from "@/lib/breadcrumbs";
import ProfileSkeleton from "@/components/skeleton/profile/profile-skeleton";
import { ProfileHero } from "@/components/profile/profile-hero";
import { PersonalInfoCard } from "@/components/profile/personal-info-card";
import { PasswordCard } from "@/components/profile/password-card";
import { AccessCard } from "@/components/profile/access-card";
import { trpc } from "@/lib/trpc";

// Your own account across the page's width: who you are, your details and
// what your role allows on the left, your password on the right.
export default function ProfilePage() {
  const { data: profile, isLoading } = trpc.userQuery.me.useQuery(undefined, {
    retry: false,
  });

  return (
    <PageWrapper
      breadcrumbs={sectionTrail("profile")}
      title='Profile'
      description='View and update your account details'>
      {isLoading || !profile ? (
        <ProfileSkeleton />
      ) : (
        <div className='mt-6 flex flex-col gap-4'>
          <ProfileHero profile={profile} />
          <div className='grid items-start gap-4 xl:grid-cols-5'>
            <div className='flex flex-col gap-4 xl:col-span-3'>
              <PersonalInfoCard profile={profile} />
              <AccessCard role={profile.role} />
            </div>
            <div className='xl:col-span-2'>
              <PasswordCard />
            </div>
          </div>
        </div>
      )}
    </PageWrapper>
  );
}
