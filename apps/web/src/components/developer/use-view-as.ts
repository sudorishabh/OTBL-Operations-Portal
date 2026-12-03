"use client";
import { useState } from "react";
import toast from "react-hot-toast";
import { authClient, authErrorMessage } from "@/lib/auth-client";
import { useConfirm } from "@/contexts/ConfirmContext";

// Lets a developer see the portal as another user, after asking. The banner
// at the top takes them back.
export const useViewAs = () => {
  const confirm = useConfirm();
  const [viewing, setViewing] = useState<number | null>(null);

  const viewAs = async (user: { id: number; name: string; role?: string }) => {
    if (user.role === "developer") {
      toast.error("You can't view the portal as another developer.");
      return;
    }
    const ok = await confirm({
      title: `See the portal as ${user.name}?`,
      description:
        "You'll see and do exactly what they can, for up to an hour. A strip at the top takes you back to your account.",
      confirmText: "View as them",
    });
    if (!ok) return;
    setViewing(user.id);
    const { error } = await authClient.admin.impersonateUser({
      userId: String(user.id),
    });
    if (error) {
      setViewing(null);
      toast.error(authErrorMessage(error, "Couldn't view as this user"));
      return;
    }
    // A full load, so nothing loaded for the developer stays.
    window.location.assign("/dashboard");
  };

  return { viewAs, isStarting: viewing !== null };
};
