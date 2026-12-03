"use client";
import React, { useEffect, useState } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import toast from "react-hot-toast";
import {
  Mail,
  Pencil,
  Phone,
  ShieldCheck,
  User,
  UserRound,
} from "lucide-react";
import { userSchemas, type userTypes } from "@pkg/schema";
import { capitalizeEachWord } from "@pkg/utils";
import { Form } from "@/components/ui/form";
import Input from "@/components/shared/input";
import CustomButton from "@/components/shared/btn";
import { trpc } from "@/lib/trpc";
import { saveConfirmation, useConfirm } from "@/contexts/ConfirmContext";
import { useApiError } from "@/hooks/useApiError";
import { useAuthContext } from "@/contexts/AuthContext";
import { ProfileCard } from "./profile-card";
import { roleLabel } from "./profile-format";

export interface EditableProfile {
  id: number;
  name: string | null;
  email: string | null;
  contact_number: string | null;
  role: string;
}

const formValues = (profile: EditableProfile): userTypes.UpdateUserType => ({
  id: profile.id,
  name: profile.name ?? "",
  email: profile.email ?? "",
  contact_number: profile.contact_number ?? "",
  role: profile.role as userTypes.UpdateUserType["role"],
});

const Field = ({
  Icon,
  label,
  value,
  muted,
}: {
  Icon: React.ElementType;
  label: string;
  value: string;
  muted?: boolean;
}) => (
  <div className='flex min-w-0 items-start gap-3 rounded-lg border border-gray-100 bg-gray-50/60 p-3.5'>
    <span className='flex size-9 shrink-0 items-center justify-center rounded-lg bg-cyan-900/[0.07] text-cyan-800'>
      <Icon className='size-4' />
    </span>
    <div className='min-w-0'>
      <p className='text-[10px] font-semibold uppercase tracking-wider text-gray-500'>
        {label}
      </p>
      <p
        className={
          muted
            ? "mt-0.5 truncate text-sm text-gray-400 italic"
            : "mt-0.5 truncate text-sm font-semibold text-cyan-950"
        }
        title={value}>
        {value}
      </p>
    </div>
  </div>
);

// Your name, email, phone and role, shown as tiles; all but the role are
// editable in place.
export const PersonalInfoCard = ({ profile }: { profile: EditableProfile }) => {
  const { refetchUser } = useAuthContext();
  const { handleError } = useApiError();
  const confirm = useConfirm();
  const utils = trpc.useUtils();
  const [editing, setEditing] = useState(false);

  const form = useForm<userTypes.UpdateUserType>({
    resolver: zodResolver(userSchemas.updateUserSchema),
    defaultValues: formValues(profile),
  });

  useEffect(() => {
    form.reset(formValues(profile));
  }, [profile, form]);

  const updateProfile = trpc.userMutation.updateUserByAdmin.useMutation({
    onSuccess: async () => {
      toast.success("Profile updated");
      setEditing(false);
      await utils.userQuery.me.invalidate();
      refetchUser();
    },
    onError: (error: any) => handleError(error, { showToast: true }),
  });

  const cancel = () => {
    form.reset(formValues(profile));
    setEditing(false);
  };

  const contact = profile.contact_number?.trim();

  return (
    <ProfileCard
      Icon={UserRound}
      title='Personal information'
      description='Your name, email and contact number as people in OTBL see them.'
      action={
        !editing && (
          <CustomButton
            text='Edit'
            variant='outline'
            Icon={Pencil}
            className='h-8 px-3 text-xs'
            onClick={() => setEditing(true)}
          />
        )
      }>
      {!editing ? (
        <div className='grid gap-3 sm:grid-cols-2'>
          <Field
            Icon={User}
            label='Full name'
            value={capitalizeEachWord(profile.name ?? "") || "—"}
          />
          <Field
            Icon={Mail}
            label='Email'
            value={profile.email ?? "—"}
          />
          <Field
            Icon={Phone}
            label='Contact number'
            value={contact || "Not added yet"}
            muted={!contact}
          />
          <Field
            Icon={ShieldCheck}
            label='Role'
            value={`${roleLabel(profile.role)} · set by an administrator`}
          />
        </div>
      ) : (
        <Form {...form}>
          <form
            onSubmit={form.handleSubmit(async (values) => {
              if (await confirm(saveConfirmation("your profile"))) {
                updateProfile.mutate({ ...values, password: undefined });
              }
            })}
            className='space-y-4'>
            <div className='grid gap-4 sm:grid-cols-2'>
              <Input
                control={form.control}
                fieldName='name'
                Label='Full name'
                LabelIcon={User}
                placeholder='Your name'
              />
              <Input
                control={form.control}
                fieldName='email'
                Label='Email'
                LabelIcon={Mail}
                type='email'
                placeholder='Email address'
              />
              <Input
                control={form.control}
                fieldName='contact_number'
                Label='Contact number'
                LabelIcon={Phone}
                type='tel'
                placeholder='98765 43210 or 011-23456789'
                optional
              />
            </div>
            <div className='flex flex-col-reverse gap-3 border-t border-gray-100 pt-4 sm:flex-row sm:items-center sm:justify-between'>
              <p className='text-xs text-gray-500'>
                Your role can only be changed by an administrator.
              </p>
              <div className='flex justify-end gap-2'>
                <CustomButton
                  text='Cancel'
                  type='button'
                  variant='outline'
                  onClick={cancel}
                />
                <CustomButton
                  text='Save changes'
                  type='submit'
                  variant='primary'
                  loading={updateProfile.isPending}
                  disableForViewer
                />
              </div>
            </div>
          </form>
        </Form>
      )}
    </ProfileCard>
  );
};
