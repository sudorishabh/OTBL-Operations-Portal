"use client";
import React, { useState } from "react";
import {
  FileDown,
  HardHat,
  MoreHorizontal,
  Pencil,
  Trash2,
} from "lucide-react";
import toast from "react-hot-toast";
import { trpc } from "@/lib/trpc";
import { deleteConfirmation, useConfirm } from "@/contexts/ConfirmContext";
import { useApiError } from "@/hooks/useApiError";
import { useIsViewer } from "@/contexts/AuthContext";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import JobOrderVendorsDialog from "./job-order-vendors-dialog";
import type { JobOrder, JobOrderWorkOrder } from "./job-order-dialog";
import useJobOrderFormDownload from "./use-job-order-form-download";

interface Props {
  restorationId: number;
  jobOrder: JobOrder;
  workOrder: JobOrderWorkOrder;
  onEdit: () => void;
}

// A job order's menu, for acting on the job order itself: download its form,
// edit it, choose its vendors and delete it. Its paperwork is on its row.
// Anyone can download the form. A job order with expenses can't be deleted;
// the server says so.
const JobOrderActions = ({
  restorationId,
  jobOrder,
  workOrder,
  onEdit,
}: Props) => {
  const isViewer = useIsViewer();
  const { download, isDownloading } = useJobOrderFormDownload(workOrder);
  const [vendorsOpen, setVendorsOpen] = useState(false);
  const { handleError } = useApiError();
  const utils = trpc.useUtils();

  const confirm = useConfirm();
  const deleteJobOrder = trpc.jobOrderMutation.deleteJobOrder.useMutation({
    onSuccess: async () => {
      toast.success("Job order deleted");
      // Its certificate no longer uses up the schedule of rates.
      await Promise.all([
        utils.jobOrderQuery.getJobOrders.invalidate({
          work_order_site_id: restorationId,
        }),
        utils.restorationQuery.getRestoration.invalidate(),
        utils.workOrderQuery.getWorkOrderDetails.invalidate(),
      ]);
    },
    onError: (error: unknown) => handleError(error, { showToast: true }),
  });

  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <button
            type='button'
            aria-label={`Job order ${jobOrder.jo_number} actions`}
            className='rounded-md p-1.5 text-gray-400 transition-colors hover:bg-gray-100 hover:text-gray-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gray-300 data-[state=open]:bg-gray-100 data-[state=open]:text-gray-700'>
            <MoreHorizontal className='size-4' />
          </button>
        </DropdownMenuTrigger>
        <DropdownMenuContent
          align='end'
          className='w-60'>
          <DropdownMenuItem
            disabled={isDownloading}
            onSelect={() => download(jobOrder)}>
            <FileDown className='size-4 text-gray-500' />
            {isDownloading ? "Downloading..." : "Download job order form"}
          </DropdownMenuItem>
          {!isViewer && (
            <>
              <DropdownMenuSeparator />
              <DropdownMenuItem onSelect={onEdit}>
                <Pencil className='size-4 text-gray-500' />
                Edit job order
              </DropdownMenuItem>
              <DropdownMenuItem onSelect={() => setVendorsOpen(true)}>
                <HardHat className='size-4 text-gray-500' />
                Vendors
                <span className='ml-auto text-xs tabular-nums text-gray-400'>
                  {jobOrder.vendors.length || "None yet"}
                </span>
              </DropdownMenuItem>
              <DropdownMenuSeparator />
              <DropdownMenuItem
                disabled={deleteJobOrder.isPending}
                onSelect={async () => {
                  const confirmed = await confirm(
                    deleteConfirmation(`job order ${jobOrder.jo_number}`),
                  );
                  if (confirmed) deleteJobOrder.mutate({ id: jobOrder.id });
                }}
                variant='destructive'>
                <Trash2 className='size-4' />
                Delete job order
              </DropdownMenuItem>
            </>
          )}
        </DropdownMenuContent>
      </DropdownMenu>

      <JobOrderVendorsDialog
        restorationId={restorationId}
        jobOrder={jobOrder}
        open={vendorsOpen}
        onClose={() => setVendorsOpen(false)}
      />
    </>
  );
};

export default JobOrderActions;
