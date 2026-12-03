"use client";
import React, { useMemo, useState } from "react";
import { format, isToday, isYesterday } from "date-fns";
import { History, ListFilter, UserRound, Zap } from "lucide-react";
import { trpc } from "@/lib/trpc";
import { useDebounce } from "@/hooks/useDebounce";
import Error from "@/components/shared/error";
import NoFetchData from "@/components/shared/no-fetch-data";
import TablePagination from "@/components/shared/table-pagination";
import { LIST_FRAME } from "@/components/shared/list-table";
import {
  ALL,
  ClearFiltersButton,
  FilterBar,
  SearchFilter,
  SelectFilter,
} from "@/components/filters/list-filters";
import StartEndDateFilter from "@/components/filters/start-end-date-filter";
import HistoryEntry, { type HistoryEntryData } from "./history-entry";
import { ACTION_LABELS, ENTITY_LABELS } from "./history-labels";

const PAGE_SIZE = 30;

const ENTITY_OPTIONS = [
  { label: "All records", value: ALL },
  ...Object.entries(ENTITY_LABELS).map(([value, { many }]) => ({
    label: many,
    value,
  })),
];

const ACTION_OPTIONS = [
  { label: "Any change", value: ALL },
  ...Object.entries(ACTION_LABELS).map(([value, { label }]) => ({
    label,
    value,
  })),
];

type HistoryPageData = {
  entries: HistoryEntryData[];
  pagination: { total: number };
};

// "Today", "Yesterday", or the day itself.
const dayHeading = (date: Date) =>
  isToday(date)
    ? "Today"
    : isYesterday(date)
      ? "Yesterday"
      : format(date, "EEEE, d MMM yyyy");

// The entries of a page, a group for each day.
const byDay = (entries: HistoryEntryData[]) => {
  const groups: { day: string; date: Date; entries: HistoryEntryData[] }[] = [];
  for (const entry of entries) {
    const date = new Date(entry.created_at);
    const day = format(date, "yyyy-MM-dd");
    const last = groups.at(-1);
    if (last?.day === day) last.entries.push(entry);
    else groups.push({ day, date, entries: [entry] });
  }
  return groups;
};

const HistorySkeleton = () => (
  <div className={LIST_FRAME}>
    <ul className='divide-y divide-gray-100'>
      {Array.from({ length: 8 }, (_, index) => (
        <li
          key={index}
          className='flex items-start gap-3 px-4 py-3'>
          <span className='size-8 shrink-0 animate-pulse rounded-full bg-gray-100' />
          <div className='flex-1 space-y-2 pt-1'>
            <div className='h-3 w-2/3 animate-pulse rounded bg-gray-100' />
            <div className='h-2.5 w-1/3 animate-pulse rounded bg-gray-100' />
          </div>
        </li>
      ))}
    </ul>
  </div>
);

// Every change made in the portal, newest first: who added, edited or
// deleted which record and when, with the values each change set. Narrowed by
// kind of record, change, person and day, or searched by name or code.
const HistoryPage = () => {
  const [search, setSearch] = useState("");
  const [entity, setEntity] = useState<string>(ALL);
  const [action, setAction] = useState<string>(ALL);
  const [person, setPerson] = useState<string>(ALL);
  const [from, setFrom] = useState<string | undefined>();
  const [to, setTo] = useState<string | undefined>();
  const [page, setPage] = useState(1);
  const debouncedSearch = useDebounce(search, 300);

  // Any change to the filters starts again from the first page.
  const filtered =
    <T,>(set: (value: T) => void) =>
    (value: T) => {
      set(value);
      setPage(1);
    };

  const peopleQuery = trpc.activityLogQuery.getActivityPeople.useQuery();
  const personOptions = useMemo(() => {
    const seen = new Set<number>();
    const people = (
      (peopleQuery.data ?? []) as {
        id: number | null;
        name: string | null;
      }[]
    ).filter((person) => {
      if (person.id === null || seen.has(person.id)) return false;
      seen.add(person.id);
      return true;
    });
    return [
      { label: "Anyone", value: ALL },
      ...people.map((person) => ({
        label: person.name ?? `User #${person.id}`,
        value: String(person.id),
      })),
    ];
  }, [peopleQuery.data]);

  const historyQuery = trpc.activityLogQuery.getActivity.useQuery(
    {
      page,
      limit: PAGE_SIZE,
      search: debouncedSearch.trim() || undefined,
      entity: entity === ALL ? undefined : entity,
      action:
        action === ALL ? undefined : (action as keyof typeof ACTION_LABELS),
      user_id: person === ALL ? undefined : Number(person),
      from,
      to,
    },
    { placeholderData: (previous: unknown) => previous },
  );
  const data = historyQuery.data as HistoryPageData | undefined;
  const entries = data?.entries ?? [];
  const total = data?.pagination.total ?? 0;

  const isFiltered =
    !!debouncedSearch.trim() ||
    entity !== ALL ||
    action !== ALL ||
    person !== ALL ||
    !!from ||
    !!to;

  const clearFilters = () => {
    setSearch("");
    setEntity(ALL);
    setAction(ALL);
    setPerson(ALL);
    setFrom(undefined);
    setTo(undefined);
    setPage(1);
  };

  const renderList = () => {
    if (historyQuery.isLoading) return <HistorySkeleton />;

    if (historyQuery.isError) {
      return (
        <Error
          variant='inline'
          message={historyQuery.error?.message || "Failed to load the history"}
        />
      );
    }

    if (entries.length === 0) {
      return (
        <NoFetchData
          Icon={History}
          title={isFiltered ? "No matching changes" : "No changes yet"}
          description={
            isFiltered
              ? "Try another search or clear the filters."
              : "Changes appear here as records are added, edited and deleted."
          }
        />
      );
    }

    return (
      <div className={LIST_FRAME}>
        {byDay(entries).map((group) => (
          <section key={group.day}>
            <h2 className='sticky top-0 z-10 border-b border-gray-200 bg-gray-50/95 px-4 py-1.5 text-xs font-medium text-gray-500 backdrop-blur'>
              {dayHeading(group.date)}
            </h2>
            <ul className='divide-y divide-gray-100'>
              {group.entries.map((entry) => (
                <HistoryEntry
                  key={entry.id}
                  entry={entry}
                />
              ))}
            </ul>
          </section>
        ))}
        <TablePagination
          page={page}
          pageSize={PAGE_SIZE}
          total={total}
          noun='changes'
          onPageChange={setPage}
          className='border-t border-gray-200'
        />
      </div>
    );
  };

  return (
    <div className='space-y-4'>
      <FilterBar>
        <SearchFilter
          value={search}
          onChange={filtered(setSearch)}
          placeholder='Search by name, code, person or work order'
          label='Search the history'
        />
        <SelectFilter
          label='Kind of record'
          value={entity}
          onChange={filtered(setEntity)}
          options={ENTITY_OPTIONS}
          Icon={ListFilter}
        />
        <SelectFilter
          label='Kind of change'
          value={action}
          onChange={filtered(setAction)}
          options={ACTION_OPTIONS}
          Icon={Zap}
        />
        <SelectFilter
          label='Who made it'
          value={person}
          onChange={filtered(setPerson)}
          options={personOptions}
          Icon={UserRound}
        />
        <StartEndDateFilter
          from={from}
          to={to}
          onChange={(nextFrom, nextTo) => {
            setFrom(nextFrom);
            setTo(nextTo);
            setPage(1);
          }}
        />
        {isFiltered && <ClearFiltersButton onClick={clearFilters} />}
      </FilterBar>

      {renderList()}
    </div>
  );
};

export default HistoryPage;
