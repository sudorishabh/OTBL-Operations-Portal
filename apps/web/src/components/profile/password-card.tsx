"use client";
import React, { useState } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import toast from "react-hot-toast";
import {
  Check,
  Eye,
  EyeOff,
  KeyRound,
  LockKeyhole,
  Shield,
} from "lucide-react";
import { userSchemas, type userTypes } from "@pkg/schema";
import { Form } from "@/components/ui/form";
import Input from "@/components/shared/input";
import CustomButton from "@/components/shared/btn";
import { authClient, authErrorMessage } from "@/lib/auth-client";
import { cn } from "@/lib/utils";
import { ProfileCard } from "./profile-card";
import { PASSWORD_RULES } from "./profile-format";

const EMPTY = { currentPassword: "", newPassword: "", confirmPassword: "" };

// Changing your password, with the rules a new one must meet ticked off as
// you type.
export const PasswordCard = () => {
  const [showPassword, setShowPassword] = useState(false);
  const [isSaving, setIsSaving] = useState(false);

  const form = useForm<userTypes.UpdateUserPasswordType>({
    resolver: zodResolver(userSchemas.updateUserPasswordSchema),
    defaultValues: EMPTY,
  });
  const newPassword = form.watch("newPassword") ?? "";
  const confirmPassword = form.watch("confirmPassword") ?? "";

  // Better Auth checks the current password, then signs this account out
  // everywhere else, so a leaked password stops working at once.
  const changePassword = async (values: userTypes.UpdateUserPasswordType) => {
    setIsSaving(true);
    const { error } = await authClient.changePassword({
      currentPassword: values.currentPassword,
      newPassword: values.newPassword,
      revokeOtherSessions: true,
    });
    setIsSaving(false);
    if (error) {
      if (error.code === "INVALID_PASSWORD") {
        form.setError("currentPassword", {
          message: "Current password is incorrect",
        });
        return;
      }
      toast.error(authErrorMessage(error, "Couldn't change your password."));
      return;
    }
    toast.success("Password changed");
    form.reset(EMPTY);
  };

  const checks = [
    ...PASSWORD_RULES.map((rule) => ({
      label: rule.label,
      met: rule.test(newPassword),
    })),
    {
      label: "Both new passwords match",
      met: newPassword !== "" && newPassword === confirmPassword,
    },
  ];

  return (
    <ProfileCard
      Icon={LockKeyhole}
      title='Change password'
      description="Changing it signs you out on every other device you're signed in on.">
      <Form {...form}>
        <form
          onSubmit={form.handleSubmit(changePassword)}
          className='space-y-4'>
          <Input
            control={form.control}
            fieldName='currentPassword'
            Label='Current password'
            LabelIcon={Shield}
            type='password'
            placeholder='Current password'
            autoComplete='current-password'
          />
          <Input
            control={form.control}
            fieldName='newPassword'
            Label='New password'
            LabelIcon={KeyRound}
            type={showPassword ? "text" : "password"}
            placeholder='New password'
            autoComplete='new-password'
            inputIconButton={{
              icon: showPassword ? EyeOff : Eye,
              onClick: () => setShowPassword((shown) => !shown),
            }}
          />
          <Input
            control={form.control}
            fieldName='confirmPassword'
            Label='Confirm new password'
            LabelIcon={KeyRound}
            type={showPassword ? "text" : "password"}
            placeholder='Confirm new password'
            autoComplete='new-password'
          />

          <ul
            aria-label='Password rules'
            className='grid gap-1.5 rounded-lg border border-gray-100 bg-gray-50/60 p-3 text-xs sm:grid-cols-2'>
            {checks.map((check) => (
              <li
                key={check.label}
                className={cn(
                  "flex items-center gap-2",
                  check.met ? "text-emerald-700" : "text-gray-500",
                )}>
                <span
                  className={cn(
                    "flex size-4 shrink-0 items-center justify-center rounded-full",
                    check.met
                      ? "bg-emerald-600 text-white"
                      : "border border-gray-300 bg-white",
                  )}>
                  {check.met && <Check className='size-3' />}
                </span>
                {check.label}
                <span className='sr-only'>
                  {check.met ? "(met)" : "(not met yet)"}
                </span>
              </li>
            ))}
          </ul>

          <div className='flex justify-end'>
            <CustomButton
              text='Update password'
              type='submit'
              variant='primary'
              loading={isSaving}
            />
          </div>
        </form>
      </Form>
    </ProfileCard>
  );
};
