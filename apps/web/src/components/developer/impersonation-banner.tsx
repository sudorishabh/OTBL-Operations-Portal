"use client";
import React, { useState } from "react";
import { Eye, LogOut } from "lucide-react";
import toast from "react-hot-toast";
import { authClient, authErrorMessage } from "@/lib/auth-client";
import { useAuthContext } from "@/contexts/AuthContext";

// While a developer sees the portal as someone else, a strip across the top
// says whose view it is and takes them back to their own account.
const ImpersonationBanner = () => {
  const { data } = authClient.useSession();
  const { user } = useAuthContext();
  const [isLeaving, setIsLeaving] = useState(false);

  if (!data?.session?.impersonatedBy) return null;

  const stop = async () => {
    setIsLeaving(true);
    const { error } = await authClient.admin.stopImpersonating();
    if (error) {
      setIsLeaving(false);
      toast.error(authErrorMessage(error, "Couldn't go back to your account"));
      return;
    }
    // A full load, so nothing loaded for the other user stays.
    window.location.assign("/dashboard/developer?tab=sessions");
  };

  return (
    <div
      role='status'
      className='sticky top-0 z-40 flex flex-wrap items-center justify-center gap-x-3 gap-y-1 bg-violet-700 px-4 py-1.5 text-xs text-white'>
      <span className='inline-flex items-center gap-1.5'>
        <Eye className='size-3.5' />
        Viewing the portal as{" "}
        <strong className='font-semibold'>
          {user?.name ?? data.user.name}
        </strong>
        {user?.role && (
          <span className='text-violet-200'>
            ({user.role.replace(/_/g, " ")})
          </span>
        )}
      </span>
      <button
        type='button'
        onClick={stop}
        disabled={isLeaving}
        className='inline-flex cursor-pointer items-center gap-1 rounded-md bg-white/15 px-2 py-0.5 font-medium hover:bg-white/25 disabled:opacity-60'>
        <LogOut className='size-3' />
        {isLeaving ? "Going back…" : "Back to my account"}
      </button>
    </div>
  );
};

export default ImpersonationBanner;
