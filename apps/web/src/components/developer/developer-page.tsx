"use client";
import React from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import {
  Gauge,
  MonitorSmartphone,
  RotateCcw,
  Table2,
  Upload,
  Wrench,
} from "lucide-react";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import OverviewPanel from "./overview-panel";
import DataBrowser from "./data-browser";
import ResetPanel from "./reset-panel";
import SessionsPanel from "./sessions-panel";
import ImportPanel from "./import-panel";
import MaintenancePanel from "./maintenance-panel";

// Underlined tabs along the top, as on the office page.
const TAB_TRIGGER_CLASS =
  "group -mb-px h-auto flex-none gap-2 rounded-none border-0 border-b-2 border-transparent px-0.5 py-3 text-sm font-medium text-gray-500 shadow-none hover:text-gray-800 data-[state=active]:border-emerald-600 data-[state=active]:bg-transparent data-[state=active]:text-emerald-700 data-[state=active]:shadow-none";

const TABS = [
  { value: "overview", label: "Overview", Icon: Gauge },
  { value: "data", label: "Data", Icon: Table2 },
  { value: "import", label: "Import", Icon: Upload },
  { value: "sessions", label: "Sessions", Icon: MonitorSmartphone },
  { value: "reset", label: "Reset", Icon: RotateCcw },
  { value: "maintenance", label: "Maintenance", Icon: Wrench },
] as const;

type DeveloperTab = (typeof TABS)[number]["value"];

// The developer tools, a tab each. The open tab, and the table being
// browsed, are kept in the address so a reload comes back to them.
const DeveloperPage = () => {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();

  const requested = searchParams.get("tab");
  const tab: DeveloperTab = TABS.some((item) => item.value === requested)
    ? (requested as DeveloperTab)
    : "overview";

  // The table open in the data browser, and a link followed into it.
  const table = searchParams.get("table");
  const filterColumn = searchParams.get("column");
  const filterValue = searchParams.get("value");
  const linkFilter =
    filterColumn && filterValue !== null
      ? { column: filterColumn, value: filterValue }
      : null;

  const openTab = (next: string, extra: Record<string, string> = {}) => {
    const params = new URLSearchParams(searchParams.toString());
    if (next === "overview") params.delete("tab");
    else params.set("tab", next);
    if ("table" in extra) {
      params.delete("column");
      params.delete("value");
    }
    for (const [key, value] of Object.entries(extra)) params.set(key, value);
    const query = params.toString();
    router.replace(query ? `${pathname}?${query}` : pathname, {
      scroll: false,
    });
  };

  return (
    <Tabs
      value={tab}
      onValueChange={(value) => openTab(value)}
      className='gap-4'>
      <div className='overflow-x-auto border-b border-gray-200'>
        <TabsList
          aria-label='Developer tools'
          className='h-auto gap-6 rounded-none bg-transparent p-0'>
          {TABS.map(({ value, label, Icon }) => (
            <TabsTrigger
              key={value}
              value={value}
              className={TAB_TRIGGER_CLASS}>
              <Icon className='size-4' />
              {label}
            </TabsTrigger>
          ))}
        </TabsList>
      </div>

      <TabsContent value='overview'>
        <OverviewPanel onOpenTable={(table) => openTab("data", { table })} />
      </TabsContent>

      <TabsContent value='data'>
        <DataBrowser
          tableName={table}
          initialFilter={linkFilter}
          onOpenTable={(next, filter) =>
            openTab("data", {
              table: next,
              ...(filter ?? {}),
            })
          }
        />
      </TabsContent>

      <TabsContent value='import'>
        <ImportPanel />
      </TabsContent>

      <TabsContent value='sessions'>
        <SessionsPanel />
      </TabsContent>

      <TabsContent value='reset'>
        <ResetPanel />
      </TabsContent>

      <TabsContent value='maintenance'>
        <MaintenancePanel />
      </TabsContent>
    </Tabs>
  );
};

export default DeveloperPage;
