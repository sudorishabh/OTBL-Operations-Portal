"use client";
import React, { useState } from "react";
import { ClipboardCheck } from "lucide-react";
import JobOrderCompletionDialog from "./job-order-completion-dialog";
import JobOrderDocuments from "./job-order-documents";
import type { JobOrder, JobOrderWorkOrder } from "./job-order-dialog";
import type { RestorationRate } from "./restoration-rates-table";
import { hasRecordedWork } from "./restoration-display";
import PaperworkChip from "./paperwork-chip";

interface Props {
  restorationId: number;
  jobOrder: JobOrder;
  workOrder: JobOrderWorkOrder;
  // The work order's restoration schedule of rates.
  rates: RestorationRate[];
}

// A job order's paperwork side by side on its row, in the order it comes
// in: the work done for the completion certificate, the signed certificate,
// then the invoices. Actions on the job order itself are in its menu.
const JobOrderPaperwork = ({
  restorationId,
  jobOrder,
  workOrder,
  rates,
}: Props) => {
  const [completionOpen, setCompletionOpen] = useState(false);
  const isRecorded = hasRecordedWork(jobOrder);

  return (
    <div className='flex flex-wrap items-center gap-1'>
      <PaperworkChip
        Icon={ClipboardCheck}
        label={isRecorded ? "Work recorded" : "Work not recorded"}
        title='Work completion certificate'
        isFilled={isRecorded}
        filledStyle='bg-violet-50 text-violet-700 ring-violet-200 hover:bg-violet-100'
        onClick={() => setCompletionOpen(true)}
      />
      <JobOrderDocuments
        restorationId={restorationId}
        jobOrder={jobOrder}
        kind='certificates'
      />
      <JobOrderDocuments
        restorationId={restorationId}
        jobOrder={jobOrder}
        kind='invoices'
      />

      <JobOrderCompletionDialog
        restorationId={restorationId}
        jobOrder={jobOrder}
        workOrder={workOrder}
        rates={rates}
        open={completionOpen}
        onClose={() => setCompletionOpen(false)}
      />
    </div>
  );
};

export default JobOrderPaperwork;
