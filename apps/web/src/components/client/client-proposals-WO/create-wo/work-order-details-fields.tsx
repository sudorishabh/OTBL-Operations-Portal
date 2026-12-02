"use client";
import React from "react";
import Input from "@/components/shared/input";
import RecordCodeField from "@/components/shared/record-code-field";
import DocumentsField from "@/components/shared/documents-field";
import type { StoredDocument } from "@/lib/documents";
import { useFormContext, useWatch } from "react-hook-form";
import ProcessTypeField from "./process-type-field";

interface Props {
  // The saved work order's code; left out when creating one.
  code?: string | null;
  // The process type is fixed once the work order exists.
  showProcessType?: boolean;
  files: File[];
  onFilesChange: (files: File[]) => void;
  existing?: StoredDocument[];
  onRemoveExisting?: (index: number) => void;
  filesError: string;
  isUploading: boolean;
  progress: number;
}

// The work order's own details and documents, shared by the create and edit
// forms. Reads the form from context. The work order is known by its code,
// numbered by the server when it is created from the financial year it
// starts in, so a new one shows the code its start date gives it.
const WorkOrderDetailsFields = ({
  code,
  showProcessType = true,
  files,
  onFilesChange,
  existing,
  onRemoveExisting,
  filesError,
  isUploading,
  progress,
}: Props) => {
  const form = useFormContext();
  const startDate = useWatch({ control: form.control, name: "start_date" });

  return (
    <div className='space-y-4'>
      {showProcessType && <ProcessTypeField />}

      <div className='grid grid-cols-1 md:grid-cols-3 gap-4'>
        <RecordCodeField
          kind='WORK_ORDER'
          code={code}
          startDate={startDate}
          label='Work Order Code'
        />

        <Input
          control={form.control}
          fieldName='purchase_order_code'
          Label='Purchase Order Code'
          placeholder='As on the purchase order'
        />

        <Input
          control={form.control}
          fieldName='agreement_number'
          Label='Agreement Number'
          placeholder='Enter agreement number'
        />
        <Input
          control={form.control}
          fieldName='rate_contract_number'
          Label='Rate Contract Number'
          placeholder='Enter rate contract number'
        />

        <Input
          control={form.control}
          fieldName='start_date'
          Label='Start Date'
          isDate
        />
        <Input
          control={form.control}
          fieldName='end_date'
          Label='End Date'
          isDate
        />
        <Input
          control={form.control}
          fieldName='handing_over_date'
          Label='Handing Over Date'
          isDate
        />

        <Input
          control={form.control}
          fieldName='area'
          Label='Area'
          placeholder='Enter area'
        />
      </div>

      <div className='grid grid-cols-1 md:grid-cols-2 gap-4'>
        <Input
          control={form.control}
          fieldName='remarks'
          Label='Remarks'
          isTextArea
          optional
          placeholder='Enter remarks'
        />

        <Input
          control={form.control}
          fieldName='description'
          Label='Description'
          isTextArea
          optional
          placeholder='Enter description'
        />
      </div>

      <div>
        <DocumentsField
          label='Work Order Documents *'
          files={files}
          onFilesChange={onFilesChange}
          existing={existing}
          onRemoveExisting={onRemoveExisting}
          isUploading={isUploading}
          progress={progress}
        />
        {filesError && (
          <p className='mt-1 text-xs text-destructive'>{filesError}</p>
        )}
      </div>
    </div>
  );
};

export default WorkOrderDetailsFields;
