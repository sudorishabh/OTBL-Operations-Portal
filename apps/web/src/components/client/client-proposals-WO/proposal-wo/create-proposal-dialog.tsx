"use client";
import React, { useEffect, useCallback, useState } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import DialogWindow from "@/components/shared/dialog-window";
import {
  Form,
  FormControl,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from "@/components/ui/form";
import CustomInput from "@/components/shared/input";
import RecordCodeField from "@/components/shared/record-code-field";
import OfficePicker from "@/components/shared/office-picker";
import CustomButton from "@/components/shared/btn";
import { trpc } from "@/lib/trpc";
import { saveConfirmation, useConfirm } from "@/contexts/ConfirmContext";
import CustomForm from "@/components/shared/form";
import toast from "react-hot-toast";
import { useHandleParams } from "@/hooks/useHandleParams";
import DocumentsField from "@/components/shared/documents-field";
import { useSharePointUpload } from "@/hooks/useSharePointUpload";
import { useApiError } from "@/hooks/useApiError";
import {
  toDocuments,
  toStoredDocument,
  type StoredDocument,
} from "@/lib/documents";
import { proposalSchemas } from "@pkg/schema";
import { z } from "zod";

// Documents are picked as files and uploaded on submit, so the form omits them.
const proposalFormSchema = proposalSchemas.baseProposalSchema.omit({
  documents: true,
});
type ProposalFormInput = z.input<typeof proposalFormSchema>;
type ProposalFormValues = z.output<typeof proposalFormSchema>;

const EMPTY_FORM: ProposalFormInput = {
  title: "",
  description: "",
  office_id: undefined as unknown as number,
  proposal_submission_date: undefined as unknown as Date,
};

interface Props {
  clientId: number;
}

// Adds a proposal, or edits one when opened with `edit-proposal`.
const CreateProposalDialog = ({ clientId }: Props) => {
  const [files, setFiles] = useState<File[]>([]);
  const [savedDocuments, setSavedDocuments] = useState<StoredDocument[]>([]);
  const [filesError, setFilesError] = useState("");
  const { deleteParams, getParam } = useHandleParams();
  const { handleError } = useApiError();
  const confirm = useConfirm();
  const mode = getParam("dialog");
  const isAddMode = mode === "create-proposal";
  const isEditMode = mode === "edit-proposal";
  const isOpenDialog = isAddMode || isEditMode;
  const proposalId = Number(getParam("proposal-id"));

  const { data: editing } = trpc.proposalQuery.getProposalById.useQuery(
    { proposal_id: proposalId },
    { enabled: isEditMode && !!proposalId },
  );
  const editingProposal = isEditMode ? editing?.proposal : undefined;

  const {
    uploadFiles,
    isUploading,
    progress,
    reset: resetUpload,
  } = useSharePointUpload({
    folderPath: "/Proposals",
    // The folder is shared by all proposals; never overwrite another's file.
    conflictBehavior: "rename",
  });

  const form = useForm<ProposalFormInput, unknown, ProposalFormValues>({
    resolver: zodResolver(proposalFormSchema),
    defaultValues: EMPTY_FORM,
  });

  const utils = trpc.useUtils();

  const addProposal = trpc.proposalMutation.createProposal.useMutation({
    onSuccess: (data: { code: string }) => {
      utils.proposalQuery.getProposalsByClient.invalidate();
      toast.success(`Proposal ${data.code} added`);
      handleCloseDialog();
    },
    onError: (error: any) => {
      handleError(error, { showToast: true });
    },
  });

  const updateProposal = trpc.proposalMutation.updateProposal.useMutation({
    onSuccess: () => {
      utils.proposalQuery.getProposalById.invalidate({
        proposal_id: proposalId,
      });
      utils.proposalQuery.getProposalsByClient.invalidate();
      toast.success("Proposal updated");
      handleCloseDialog();
    },
    onError: (error: any) => {
      handleError(error, { showToast: true });
    },
  });

  const handleCloseDialog = useCallback(() => {
    if (isUploading) {
      toast.error("Please wait for the document to finish uploading.");
      return;
    }
    deleteParams(isEditMode ? ["dialog", "proposal-id"] : ["dialog"]);

    setTimeout(() => {
      form.reset(EMPTY_FORM);
      setFiles([]);
      setSavedDocuments([]);
      setFilesError("");
      resetUpload();
    }, 500);
  }, [deleteParams, form, isEditMode, isUploading, resetUpload]);

  useEffect(() => {
    if (isAddMode) {
      form.reset(EMPTY_FORM);
      setFiles([]);
      setFilesError("");
      resetUpload();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isAddMode]);

  useEffect(() => {
    if (!editingProposal) return;
    form.reset({
      title: editingProposal.title,
      description: editingProposal.description ?? "",
      office_id: editingProposal.office_id,
      proposal_submission_date: new Date(
        editingProposal.proposal_submission_date,
      ),
    });
    setFiles([]);
    setSavedDocuments(toDocuments(editingProposal.documents));
    setFilesError("");
    resetUpload();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [editingProposal]);

  const handleFilesChange = (nextFiles: File[]) => {
    setFiles(nextFiles);
    if (nextFiles.length > 0) setFilesError("");
  };

  async function onSubmit(values: ProposalFormValues) {
    if (savedDocuments.length + files.length === 0) {
      setFilesError("Upload at least one document");
      return;
    }
    // Asked before anything uploads, so nothing is left behind if not.
    if (
      isEditMode &&
      !(await confirm(
        saveConfirmation(`proposal ${editingProposal?.code ?? ""}`.trim()),
      ))
    ) {
      return;
    }

    const uploaded = files.length > 0 ? await uploadFiles(files) : [];
    if (!uploaded) return;
    const documents = [...savedDocuments, ...uploaded.map(toStoredDocument)];

    if (isEditMode) {
      updateProposal.mutate({ ...values, proposal_id: proposalId, documents });
      return;
    }

    addProposal.mutate({ ...values, client_id: clientId, documents });
  }

  const isSubmitting =
    form.formState.isSubmitting ||
    addProposal.isPending ||
    updateProposal.isPending ||
    isUploading;

  return (
    <DialogWindow
      title={isEditMode ? "Edit Proposal" : "Add Proposal"}
      description={
        isEditMode
          ? `Update ${editingProposal?.code ?? "the proposal"}'s details`
          : "Add a new proposal; its code is given automatically"
      }
      open={isOpenDialog}
      size='lg'
      setOpen={handleCloseDialog}>
      <Form {...form}>
        <CustomForm onSubmit={form.handleSubmit(onSubmit)}>
          <RecordCodeField
            kind='PROPOSAL'
            code={isEditMode ? (editingProposal?.code ?? null) : undefined}
            className='sm:max-w-60'
          />

          <div className='grid grid-cols-1 md:grid-cols-2 gap-4'>
            <CustomInput
              control={form.control}
              fieldName='title'
              Label='Title'
              placeholder='Enter title'
            />

            <CustomInput
              control={form.control}
              fieldName='proposal_submission_date'
              Label='Submission Date'
              isDate={true}
              placeholder='Select date'
            />
          </div>

          <CustomInput
            control={form.control}
            fieldName='description'
            Label='Description'
            isTextArea={true}
            placeholder='Enter description'
            optional
          />

          {/* A section of its own, with room to search and page through
              every office. */}
          <FormField
            control={form.control}
            name='office_id'
            render={({ field, fieldState }) => (
              <FormItem className='space-y-1 min-w-0'>
                <FormLabel className='text-xs font-medium text-neutral-700'>
                  Office
                </FormLabel>
                <FormControl>
                  <OfficePicker
                    value={field.value}
                    onChange={field.onChange}
                    invalid={!!fieldState.error}
                  />
                </FormControl>
                <FormMessage className='text-xs' />
              </FormItem>
            )}
          />

          <div>
            <DocumentsField
              label='Proposal Documents'
              files={files}
              onFilesChange={handleFilesChange}
              existing={savedDocuments}
              onRemoveExisting={(index) =>
                setSavedDocuments((prev) => prev.filter((_, i) => i !== index))
              }
              isUploading={isUploading}
              progress={progress}
            />
            {filesError && (
              <p className='mt-1 text-xs text-destructive'>{filesError}</p>
            )}
          </div>

          <CustomButton
            type='submit'
            text={isUploading ? "Uploading..." : "Submit"}
            className='w-full'
            variant='primary'
            loading={isSubmitting}
            disabled={isSubmitting}
          />
        </CustomForm>
      </Form>
    </DialogWindow>
  );
};

export default CreateProposalDialog;
