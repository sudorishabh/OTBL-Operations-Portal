import React from "react";
import { type LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";

// One piece of a job order's paperwork, as a badge on its row: grey until it
// is in, then in its own colour. It opens the paperwork to read or fill in.
const PaperworkChip = ({
  Icon,
  label,
  title,
  isFilled,
  filledStyle,
  onClick,
}: {
  Icon: LucideIcon;
  label: string;
  title: string;
  isFilled: boolean;
  filledStyle: string;
  onClick: () => void;
}) => (
  <button
    type='button'
    title={title}
    onClick={onClick}
    className={cn(
      "inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-full px-2 py-0.5 text-[11px] font-medium ring-1 ring-inset transition-colors",
      isFilled
        ? filledStyle
        : "bg-gray-50 text-gray-500 ring-gray-200 hover:bg-gray-100",
    )}>
    <Icon className='size-3' />
    {label}
  </button>
);

export default PaperworkChip;
