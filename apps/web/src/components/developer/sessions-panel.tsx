"use client";
import React, { useMemo } from "react";
import { formatDistanceToNow } from "date-fns";
import {
  Eye,
  LogOut,
  MonitorSmartphone,
  RefreshCw,
  UserX,
  UsersRound,
} from "lucide-react";
import toast from "react-hot-toast";
import { trpc } from "@/lib/trpc";
import { cn } from "@/lib/utils";
import { useApiError } from "@/hooks/useApiError";
import { useConfirm } from "@/contexts/ConfirmContext";
import CustomButton from "@/components/shared/btn";
import Error from "@/components/shared/error";
import NoFetchData from "@/components/shared/no-fetch-data";
import { Skeleton } from "@/components/ui/skeleton";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  LIST_FRAME,
  ListPill,
  RowActionsButton,
  type PillTone,
} from "@/components/shared/list-table";
import { formatWhen } from "./developer-format";
import { useViewAs } from "./use-view-as";

type SessionRow = {
  id: number;
  user_id: number;
  user_name: string;
  user_email: string;
  user_role: string;
  ip_address: string | null;
  user_agent: string | null;
  impersonated_by: number | null;
  created_at: string;
  updated_at: string;
  expires_at: string;
  is_current: boolean;
};

const ROLE_TONES: Record<string, PillTone> = {
  developer: "violet",
  admin: "red",
  office_operator: "cyan",
  site_operator: "orange",
  viewer: "gray",
};

// "Chrome on Windows" from a browser's user agent, or the start of it.
const deviceOf = (agent: string | null) => {
  if (!agent) return "Unknown device";
  const browser = /Edg\//.test(agent)
    ? "Edge"
    : /Chrome\//.test(agent)
      ? "Chrome"
      : /Firefox\//.test(agent)
        ? "Firefox"
        : /Safari\//.test(agent)
          ? "Safari"
          : null;
  const system = /Windows/.test(agent)
    ? "Windows"
    : /Android/.test(agent)
      ? "Android"
      : /iPhone|iPad/.test(agent)
        ? "iOS"
        : /Mac OS/.test(agent)
          ? "macOS"
          : /Linux/.test(agent)
            ? "Linux"
            : null;
  if (browser && system) return `${browser} on ${system}`;
  return browser ?? system ?? agent.slice(0, 40);
};

// Everyone signed in, newest activity first. A sign-in can be ended, a
// person signed out everywhere, or everyone else at once; and a developer can
// see the portal as anyone who isn't one.
const SessionsPanel = () => {
  const { handleError } = useApiError();
  const confirm = useConfirm();
  const utils = trpc.useUtils();
  const query = trpc.developerQuery.getSessions.useQuery(undefined, {
    refetchInterval: 30_000,
  });
  const sessions = (query.data ?? []) as SessionRow[];
  const { viewAs, isStarting } = useViewAs();

  const revokeOne = trpc.developerMutation.revokeSession.useMutation();
  const revokeUser = trpc.developerMutation.revokeUserSessions.useMutation();
  const revokeAll = trpc.developerMutation.revokeAllSessions.useMutation();

  const people = useMemo(
    () => new Set(sessions.map((session) => session.user_id)).size,
    [sessions],
  );

  const refresh = () => {
    utils.developerQuery.getSessions.invalidate();
    utils.developerQuery.getOverview.invalidate();
  };

  const run = async (action: () => Promise<{ revoked: number }>) => {
    try {
      const { revoked } = await action();
      toast.success(
        `${revoked} ${revoked === 1 ? "session" : "sessions"} ended`,
      );
      refresh();
    } catch (error) {
      handleError(error);
    }
  };

  if (query.isError) {
    return (
      <Error
        variant='inline'
        message={query.error?.message || "Failed to load sessions"}
      />
    );
  }

  return (
    <div className='space-y-3'>
      <div className='flex flex-wrap items-center gap-3'>
        <p className='text-sm text-gray-600'>
          <strong className='font-semibold text-gray-900'>
            {sessions.length}
          </strong>{" "}
          {sessions.length === 1 ? "session" : "sessions"} by{" "}
          <strong className='font-semibold text-gray-900'>{people}</strong>{" "}
          {people === 1 ? "person" : "people"}
        </p>
        <div className='ml-auto flex items-center gap-2'>
          <button
            type='button'
            onClick={() => query.refetch()}
            aria-label='Refresh sessions'
            className='inline-flex size-9 cursor-pointer items-center justify-center rounded-md border border-gray-200 bg-white text-gray-500 hover:text-gray-800'>
            <RefreshCw
              className={cn("size-4", query.isFetching && "animate-spin")}
            />
          </button>
          <CustomButton
            text='Sign everyone else out'
            variant='outline'
            Icon={UsersRound}
            className='border-red-200 text-red-700 hover:bg-red-50'
            loading={revokeAll.isPending}
            onClick={async () => {
              const ok = await confirm({
                title: "Sign everyone else out?",
                description:
                  "Everyone but you has to sign in again. Unsaved work in their open forms is lost.",
                confirmText: "Sign them out",
                tone: "danger",
              });
              if (ok) run(() => revokeAll.mutateAsync());
            }}
          />
        </div>
      </div>

      {query.isLoading ? (
        <Skeleton className='h-64 rounded-lg' />
      ) : sessions.length === 0 ? (
        <NoFetchData
          Icon={MonitorSmartphone}
          title='No one is signed in'
          description='Sessions appear here as people sign in.'
        />
      ) : (
        <ul className={cn(LIST_FRAME, "divide-y divide-gray-100")}>
          {sessions.map((session) => (
            <li
              key={session.id}
              className='flex flex-wrap items-center gap-x-4 gap-y-1 px-4 py-3'>
              <div className='min-w-0 flex-1 basis-56'>
                <p className='flex flex-wrap items-center gap-2 text-sm font-medium text-gray-900'>
                  {session.user_name}
                  <ListPill tone={ROLE_TONES[session.user_role] ?? "gray"}>
                    {session.user_role.replace(/_/g, " ")}
                  </ListPill>
                  {session.is_current && (
                    <ListPill tone='green'>This browser</ListPill>
                  )}
                  {session.impersonated_by && (
                    <ListPill tone='yellow'>Viewed by a developer</ListPill>
                  )}
                </p>
                <p className='truncate text-xs text-gray-500'>
                  {session.user_email}
                </p>
              </div>
              <div className='min-w-0 basis-48 text-xs text-gray-500'>
                <p className='flex items-center gap-1 text-gray-700'>
                  <MonitorSmartphone className='size-3.5 shrink-0' />
                  {deviceOf(session.user_agent)}
                </p>
                <p className='font-mono'>{session.ip_address ?? "—"}</p>
              </div>
              <div
                className='basis-40 text-xs text-gray-500'
                title={`Signed in ${formatWhen(session.created_at)} · ends ${formatWhen(session.expires_at)}`}>
                <p className='text-gray-700'>
                  Active{" "}
                  {formatDistanceToNow(new Date(session.updated_at), {
                    addSuffix: true,
                  })}
                </p>
                <p>
                  Ends{" "}
                  {formatDistanceToNow(new Date(session.expires_at), {
                    addSuffix: true,
                  })}
                </p>
              </div>
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <RowActionsButton label={`Session of ${session.user_name}`} />
                </DropdownMenuTrigger>
                <DropdownMenuContent align='end'>
                  {!session.is_current && session.user_role !== "developer" && (
                    <>
                      <DropdownMenuItem
                        disabled={isStarting}
                        onClick={() =>
                          viewAs({
                            id: session.user_id,
                            name: session.user_name,
                            role: session.user_role,
                          })
                        }>
                        <Eye className='size-4' />
                        View the portal as them
                      </DropdownMenuItem>
                      <DropdownMenuSeparator />
                    </>
                  )}
                  <DropdownMenuItem
                    onClick={async () => {
                      const ok = await confirm({
                        title: session.is_current
                          ? "End your own session?"
                          : `End this session of ${session.user_name}?`,
                        description: session.is_current
                          ? "You'll be signed out of this browser."
                          : "They'll have to sign in again on this device.",
                        confirmText: "End session",
                        tone: "danger",
                      });
                      if (ok)
                        run(() => revokeOne.mutateAsync({ id: session.id }));
                    }}>
                    <LogOut className='size-4' />
                    End this session
                  </DropdownMenuItem>
                  <DropdownMenuItem
                    variant='destructive'
                    onClick={async () => {
                      const ok = await confirm({
                        title: `Sign ${session.user_name} out everywhere?`,
                        description:
                          "Every device they're signed in on has to sign in again.",
                        confirmText: "Sign out everywhere",
                        tone: "danger",
                      });
                      if (ok)
                        run(() =>
                          revokeUser.mutateAsync({ userId: session.user_id }),
                        );
                    }}>
                    <UserX className='size-4' />
                    Sign out everywhere
                  </DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
};

export default SessionsPanel;
