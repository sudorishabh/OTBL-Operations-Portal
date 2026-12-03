"use client";
import React, { useState } from "react";
import Link from "next/link";
import {
  DatabaseBackup,
  ExternalLink,
  History,
  Trash2,
  Wrench,
} from "lucide-react";
import toast from "react-hot-toast";
import { trpc } from "@/lib/trpc";
import { useApiError } from "@/hooks/useApiError";
import { useConfirm } from "@/contexts/ConfirmContext";
import CustomButton from "@/components/shared/btn";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { formatCount } from "./developer-format";
import { useFullBackup } from "./use-full-backup";
import type { DeveloperOverview } from "./overview-panel";

const HISTORY_AGES = [
  { value: "30", label: "Older than 30 days" },
  { value: "90", label: "Older than 90 days" },
  { value: "180", label: "Older than 6 months" },
  { value: "365", label: "Older than a year" },
  { value: "0", label: "All of it" },
];

const Card = ({
  Icon,
  title,
  description,
  children,
}: {
  Icon: React.ElementType;
  title: string;
  description: string;
  children: React.ReactNode;
}) => (
  <section className='flex flex-col rounded-lg border border-gray-200 bg-white p-4'>
    <h2 className='flex items-center gap-2 text-sm font-semibold text-gray-800'>
      <Icon className='size-4 text-gray-400' />
      {title}
    </h2>
    <p className='mt-1 text-xs text-gray-500'>{description}</p>
    <div className='mt-auto pt-3'>{children}</div>
  </section>
);

// Upkeep: keeping a backup, trimming the history, and the pages a developer
// often needs next.
const MaintenancePanel = () => {
  const { handleError } = useApiError();
  const confirm = useConfirm();
  const utils = trpc.useUtils();
  const backup = useFullBackup();
  const [age, setAge] = useState("90");
  const overview = trpc.developerQuery.getOverview.useQuery();
  const historyRows =
    (overview.data as DeveloperOverview | undefined)?.tables.find(
      (table) => table.name === "activity_log",
    )?.rows ?? null;
  const clearHistory = trpc.developerMutation.clearHistory.useMutation();

  const clear = async () => {
    const label = HISTORY_AGES.find((item) => item.value === age)?.label;
    const ok = await confirm({
      title: "Clear the history?",
      description: `${label} is deleted from the History page for good. A note that you cleared it stays.`,
      confirmText: "Clear history",
      tone: "danger",
    });
    if (!ok) return;
    try {
      const result = await clearHistory.mutateAsync({
        olderThanDays: Number(age),
      });
      toast.success(`${formatCount(result.deleted)} history entries cleared`);
      utils.developerQuery.getOverview.invalidate();
      utils.activityLogQuery.invalidate();
    } catch (error) {
      handleError(error);
    }
  };

  return (
    <div className='grid gap-4 md:grid-cols-2 xl:grid-cols-3'>
      <Card
        Icon={DatabaseBackup}
        title='Full backup'
        description='Every table in one JSON file. Keep one before bulk changes or a reset, and load it back from the Import tab.'>
        <CustomButton
          text={
            backup.progress
              ? `Backing up ${backup.progress}`
              : "Download a full backup"
          }
          variant='outline'
          Icon={DatabaseBackup}
          className='w-full'
          onClick={backup.download}
          loading={backup.isRunning}
        />
      </Card>

      <Card
        Icon={History}
        title='Trim the history'
        description={
          historyRows === null
            ? "Delete old entries from the History page."
            : `The history holds ${formatCount(historyRows)} entries. Delete the old ones.`
        }>
        <div className='flex gap-2'>
          <Select
            value={age}
            onValueChange={setAge}>
            <SelectTrigger className='h-9 flex-1 bg-white'>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {HISTORY_AGES.map((item) => (
                <SelectItem
                  key={item.value}
                  value={item.value}>
                  {item.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <CustomButton
            text='Clear'
            variant='outline'
            Icon={Trash2}
            className='border-red-200 text-red-700 hover:bg-red-50'
            onClick={clear}
            loading={clearHistory.isPending}
          />
        </div>
      </Card>

      <Card
        Icon={Wrench}
        title='Elsewhere'
        description='Pages that go with these tools.'>
        <ul className='space-y-1.5 text-sm'>
          {[
            { href: "/dashboard/history", label: "History of every change" },
            { href: "/dashboard/user", label: "User management" },
            { href: "/dashboard/office-site", label: "Offices & sites" },
          ].map((link) => (
            <li key={link.href}>
              <Link
                href={link.href}
                className='inline-flex items-center gap-1 text-emerald-700 hover:underline'>
                {link.label}
                <ExternalLink className='size-3' />
              </Link>
            </li>
          ))}
        </ul>
      </Card>
    </div>
  );
};

export default MaintenancePanel;
