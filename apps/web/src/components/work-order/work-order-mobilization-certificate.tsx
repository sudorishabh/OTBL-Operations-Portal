"use client";
import React, { useState } from "react";
import { ExternalLink, FileBadge, Upload } from "lucide-react";
import toast from "react-hot-toast";
import { trpc } from "@/lib/trpc";
import { saveConfirmation, useConfirm } from "@/contexts/ConfirmContext";
import { cn } from "@/lib/utils";
import { useApiError } from "@/hooks/useApiError";
import { useSharePointUpload } from "@/hooks/useSharePointUpload";
import { useIsOfficeOperatorOrAdmin } from "@/contexts/AuthContext";
import {
  toDocuments,
  toStoredDocument,
  type StoredDocument,
} from "@/lib/documents";
import DialogWindow from "@/components/shared/dialog-window";
import CustomButton from "@/components/shared/btn";
import DocumentsField from "@/components/shared/documents-field";
import DocumentsMenu from "@/components/shared/documents-menu";

interface Props {
  workOrderId: number;
  workOrderCode: string;
  documents: unknown;
}

// The work order's mobilization certificate, uploaded once it is created to
// record the authorization to start work: whether it is in, a way to view
// it, and, for the office's operators and admins, a dialog to upload it.
const WorkOrderMobilizationCertificate = ({
  workOrderId,
  workOrderCode,
  documents: storedDocuments,
}: Props) => {
  const canManage = useIsOfficeOperatorOrAdmin();
  const { handleError } = useApiError();
  const utils = trpc.useUtils();
  const [open, setOpen] = useState(false);
  const [files, setFiles] = useState<File[]>([]);
  const [savedDocuments, setSavedDocuments] = useState<StoredDocument[]>([]);

  const documents = toDocuments(storedDocuments);
  const isUploaded = documents.length > 0;

  const { uploadFiles, isUploading, progress, reset } = useSharePointUpload({
    folderPath: `/WorkOrders/${workOrderId}/Mobilization`,
    conflictBehavior: "rename",
  });

  const saveDocuments =
    trpc.workOrderMutation.setMobilizationCertificate.useMutation({
      onSuccess: async () => {
        toast.success("Mobilization certificate saved");
        setOpen(false);
        await utils.workOrderQuery.getWorkOrderDetails.invalidate({
          id: workOrderId,
        });
      },
      onError: (error: unknown) => handleError(error, { showToast: true }),
    });

  const openDialog = () => {
    setFiles([]);
    setSavedDocuments(documents);
    reset();
    setOpen(true);
  };

  const confirm = useConfirm();
  const save = async () => {
    if (
      isUploaded &&
      !(await confirm(saveConfirmation("the mobilization certificate")))
    ) {
      return;
    }
    const uploaded = files.length > 0 ? await uploadFiles(files) : [];
    if (!uploaded) return;
    saveDocuments.mutate({
      id: workOrderId,
      mobilization_documents: [
        ...savedDocuments,
        ...uploaded.map(toStoredDocument),
      ],
    });
  };

  const isSaving = isUploading || saveDocuments.isPending;

  return (
    <div className='flex flex-wrap items-center gap-x-3 gap-y-2 border-t border-gray-100 px-4 py-3 sm:px-6'>
      <div
        className={cn(
          "shrink-0 rounded-md p-1.5 ring-1",
          isUploaded
            ? "bg-emerald-50 text-emerald-700 ring-emerald-100"
            : "bg-amber-50 text-amber-700 ring-amber-100",
        )}>
        <FileBadge className='size-4' />
      </div>
      <div className='min-w-0 flex-1'>
        <p className='text-xs font-semibold text-gray-800'>
          Mobilization certificate
        </p>
        <p className='text-[11px] text-gray-500'>
          {isUploaded
            ? "Authorization to start work is on record."
            : "Not uploaded yet. Upload it to record the authorization to start work."}
        </p>
      </div>
      <div className='flex shrink-0 items-center gap-1.5'>
        <DocumentsMenu documents={documents}>
          <button
            type='button'
            title='View mobilization certificate'
            className='inline-flex h-7 cursor-pointer items-center gap-1.5 rounded-md border border-emerald-200 bg-emerald-50 px-2.5 text-xs font-medium text-emerald-700 transition-colors hover:bg-emerald-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500/30'>
            <ExternalLink className='size-3' />
            {documents.length === 1 ? "View" : `${documents.length} documents`}
          </button>
        </DocumentsMenu>
        {canManage && (
          <button
            type='button'
            onClick={openDialog}
            className='inline-flex h-7 cursor-pointer items-center gap-1.5 rounded-md border border-gray-200 bg-white px-2.5 text-xs font-medium text-gray-700 transition-colors hover:bg-gray-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500/30'>
            <Upload className='size-3' />
            {isUploaded ? "Manage" : "Upload"}
          </button>
        )}
      </div>

      <DialogWindow
        title={`${workOrderCode} Mobilization Certificate`}
        description='Records the authorization to start work'
        size='md'
        heightMode='auto'
        open={open}
        setOpen={(next) => {
          if (!next && !isSaving) setOpen(false);
        }}>
        <div className='space-y-4 py-2'>
          <DocumentsField
            label='Mobilization certificate'
            files={files}
            onFilesChange={setFiles}
            existing={savedDocuments}
            onRemoveExisting={(index) =>
              setSavedDocuments((prev) => prev.filter((_, i) => i !== index))
            }
            isUploading={isUploading}
            progress={progress}
          />
          <div className='flex justify-end gap-2'>
            <CustomButton
              type='button'
              variant='outline'
              text='Cancel'
              disabled={isSaving}
              onClick={() => setOpen(false)}
            />
            <CustomButton
              type='button'
              variant='primary'
              text='Save certificate'
              loading={isSaving}
              disabled={isSaving}
              onClick={save}
            />
          </div>
        </div>
      </DialogWindow>
    </div>
  );
};

export default WorkOrderMobilizationCertificate;
