"use client";
import React, { useMemo } from "react";
import {
  Activity,
  Cpu,
  Database,
  HardDrive,
  Layers,
  RefreshCw,
  Rows3,
  Server,
  Users,
} from "lucide-react";
import { trpc } from "@/lib/trpc";
import { cn } from "@/lib/utils";
import Error from "@/components/shared/error";
import { Skeleton } from "@/components/ui/skeleton";
import { LIST_FRAME } from "@/components/shared/list-table";
import {
  formatBytes,
  formatCount,
  formatDuration,
  formatWhen,
} from "./developer-format";

export type DeveloperOverview = {
  tables: {
    name: string;
    label: string;
    group: string;
    rows: number;
    bytes: number;
    dependents: number;
  }[];
  database: {
    name: string;
    version: string;
    bytes: number;
    migrations: number | null;
    lastMigrationAt: string | null;
  };
  server: {
    node: string;
    platform: string;
    environment: string;
    uptimeSeconds: number;
    memoryBytes: number;
    heapBytes: number;
    systemMemoryBytes: number;
    freeMemoryBytes: number;
    startedAt: string;
  };
  roles: Record<string, number>;
  activeSessions: number;
};

const Stat = ({
  Icon,
  label,
  value,
  hint,
}: {
  Icon: React.ElementType;
  label: string;
  value: React.ReactNode;
  hint?: React.ReactNode;
}) => (
  <div className='rounded-lg border border-gray-200 bg-white p-4'>
    <div className='flex items-center gap-2 text-xs font-medium text-gray-500'>
      <Icon className='size-3.5' />
      {label}
    </div>
    <div className='mt-1.5 text-xl font-semibold tabular-nums text-gray-900'>
      {value}
    </div>
    {hint && <div className='mt-0.5 text-xs text-gray-400'>{hint}</div>}
  </div>
);

const Fact = ({ label, value }: { label: string; value: React.ReactNode }) => (
  <div className='flex items-baseline justify-between gap-4 py-1.5 text-sm'>
    <dt className='text-gray-500'>{label}</dt>
    <dd className='text-right font-medium text-gray-800 tabular-nums'>
      {value}
    </dd>
  </div>
);

const ROLE_ORDER = [
  "developer",
  "admin",
  "office_operator",
  "site_operator",
  "viewer",
];

// The database and server at a glance: sizes, row counts per table, who has
// which role, and how long the API has been up. A table opens in the data
// browser.
const OverviewPanel = ({
  onOpenTable,
}: {
  onOpenTable: (table: string) => void;
}) => {
  const query = trpc.developerQuery.getOverview.useQuery(undefined, {
    refetchInterval: 30_000,
  });
  const data = query.data as DeveloperOverview | undefined;

  const groups = useMemo(() => {
    const byGroup = new Map<string, DeveloperOverview["tables"]>();
    for (const table of data?.tables ?? []) {
      byGroup.set(table.group, [...(byGroup.get(table.group) ?? []), table]);
    }
    return [...byGroup.entries()];
  }, [data]);

  if (query.isError) {
    return (
      <Error
        variant='inline'
        message={query.error?.message || "Failed to load the overview"}
      />
    );
  }

  if (!data) {
    return (
      <div className='grid gap-3 sm:grid-cols-2 lg:grid-cols-4'>
        {Array.from({ length: 8 }, (_, index) => (
          <Skeleton
            key={index}
            className='h-24 rounded-lg'
          />
        ))}
      </div>
    );
  }

  const totalRows = data.tables.reduce((sum, table) => sum + table.rows, 0);
  const largest = Math.max(...data.tables.map((table) => table.rows), 1);
  const memoryUsed =
    data.server.systemMemoryBytes - data.server.freeMemoryBytes;

  return (
    <div className='space-y-4'>
      <div className='grid gap-3 sm:grid-cols-2 lg:grid-cols-4'>
        <Stat
          Icon={HardDrive}
          label='Database size'
          value={formatBytes(data.database.bytes)}
          hint={`${data.database.name} · MySQL ${data.database.version}`}
        />
        <Stat
          Icon={Rows3}
          label='Rows'
          value={formatCount(totalRows)}
          hint={`in ${data.tables.length} tables`}
        />
        <Stat
          Icon={Activity}
          label='Signed in now'
          value={formatCount(data.activeSessions)}
          hint='sessions that haven’t ended'
        />
        <Stat
          Icon={Server}
          label='API up for'
          value={formatDuration(data.server.uptimeSeconds)}
          hint={`since ${formatWhen(data.server.startedAt)}`}
        />
      </div>

      <div className='grid gap-4 lg:grid-cols-3'>
        <section className={cn(LIST_FRAME, "lg:col-span-2")}>
          <header className='flex items-center justify-between border-b border-gray-200 px-4 py-2.5'>
            <h2 className='flex items-center gap-2 text-sm font-semibold text-gray-800'>
              <Layers className='size-4 text-gray-400' />
              Tables
            </h2>
            <button
              type='button'
              onClick={() => query.refetch()}
              className='inline-flex cursor-pointer items-center gap-1 text-xs font-medium text-gray-500 hover:text-gray-800'>
              <RefreshCw
                className={cn("size-3", query.isFetching && "animate-spin")}
              />
              Refresh
            </button>
          </header>
          <div className='divide-y divide-gray-100'>
            {groups.map(([group, tables]) => (
              <div key={group}>
                <h3 className='bg-gray-50 px-4 py-1 text-[11px] font-medium uppercase tracking-wide text-gray-400'>
                  {group}
                </h3>
                <ul className='divide-y divide-gray-50'>
                  {tables.map((table) => (
                    <li key={table.name}>
                      <button
                        type='button'
                        onClick={() => onOpenTable(table.name)}
                        className='group grid w-full cursor-pointer grid-cols-[minmax(0,1fr)_5rem_4.5rem] items-center gap-3 px-4 py-2 text-left hover:bg-emerald-50/50 sm:grid-cols-[minmax(0,1fr)_8rem_5rem_4.5rem]'>
                        <span className='min-w-0'>
                          <span className='block truncate text-sm font-medium text-gray-800 group-hover:text-emerald-700'>
                            {table.label}
                          </span>
                          <span className='block truncate font-mono text-[11px] text-gray-400'>
                            {table.name}
                          </span>
                        </span>
                        <span className='hidden h-1.5 overflow-hidden rounded-full bg-gray-100 sm:block'>
                          <span
                            className='block h-full rounded-full bg-emerald-500/70'
                            style={{
                              width: `${Math.max((table.rows / largest) * 100, table.rows ? 2 : 0)}%`,
                            }}
                          />
                        </span>
                        <span className='text-right text-sm tabular-nums text-gray-700'>
                          {formatCount(table.rows)}
                        </span>
                        <span className='text-right text-xs tabular-nums text-gray-400'>
                          {formatBytes(table.bytes)}
                        </span>
                      </button>
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
        </section>

        <div className='space-y-4'>
          <section className='rounded-lg border border-gray-200 bg-white px-4 py-3'>
            <h2 className='mb-1 flex items-center gap-2 text-sm font-semibold text-gray-800'>
              <Users className='size-4 text-gray-400' />
              People by role
            </h2>
            <dl className='divide-y divide-gray-100'>
              {ROLE_ORDER.map((role) => (
                <Fact
                  key={role}
                  label={role
                    .replace(/_/g, " ")
                    .replace(/^./, (c) => c.toUpperCase())}
                  value={formatCount(data.roles[role] ?? 0)}
                />
              ))}
            </dl>
          </section>

          <section className='rounded-lg border border-gray-200 bg-white px-4 py-3'>
            <h2 className='mb-1 flex items-center gap-2 text-sm font-semibold text-gray-800'>
              <Database className='size-4 text-gray-400' />
              Database
            </h2>
            <dl className='divide-y divide-gray-100'>
              <Fact
                label='Name'
                value={data.database.name}
              />
              <Fact
                label='MySQL'
                value={data.database.version}
              />
              <Fact
                label='Migrations applied'
                value={data.database.migrations ?? "—"}
              />
              <Fact
                label='Last migration'
                value={formatWhen(data.database.lastMigrationAt)}
              />
            </dl>
          </section>

          <section className='rounded-lg border border-gray-200 bg-white px-4 py-3'>
            <h2 className='mb-1 flex items-center gap-2 text-sm font-semibold text-gray-800'>
              <Cpu className='size-4 text-gray-400' />
              Server
            </h2>
            <dl className='divide-y divide-gray-100'>
              <Fact
                label='Environment'
                value={data.server.environment}
              />
              <Fact
                label='Node.js'
                value={data.server.node}
              />
              <Fact
                label='System'
                value={data.server.platform}
              />
              <Fact
                label='API memory'
                value={`${formatBytes(data.server.memoryBytes)} (heap ${formatBytes(data.server.heapBytes)})`}
              />
              <Fact
                label='Machine memory'
                value={`${formatBytes(memoryUsed)} of ${formatBytes(data.server.systemMemoryBytes)}`}
              />
            </dl>
          </section>
        </div>
      </div>
    </div>
  );
};

export default OverviewPanel;
