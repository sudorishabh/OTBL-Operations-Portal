"use client";
import React from "react";
import { CheckCircle2, HardHat, Package } from "lucide-react";
import { CODE_PREFIX, constants } from "@pkg/utils";
import { cn } from "@/lib/utils";

const { CONTRACT_ORDER_TYPE, OIL_ZAPPER } = constants;

type OrderType = (typeof CONTRACT_ORDER_TYPE)[keyof typeof CONTRACT_ORDER_TYPE];

// Each kind of order as its card describes it.
const ORDER_TYPES = [
  {
    value: CONTRACT_ORDER_TYPE.PURCHASE_ORDER,
    label: "Purchase order",
    prefix: CODE_PREFIX.PURCHASE_ORDER,
    Icon: Package,
    description: `Buys ${OIL_ZAPPER.LABEL.toLowerCase()} for one or more sites, from one vendor, at a rate per ${OIL_ZAPPER.UNIT}.`,
  },
  {
    value: CONTRACT_ORDER_TYPE.SUB_CONTRACT,
    label: "Sub-contract",
    prefix: CODE_PREFIX.SUB_CONTRACT,
    Icon: HardHat,
    description:
      "Gives out work, such as JCB hours or labour, at one or more sites to its vendors, at a rate per unit.",
  },
] as const;

interface Props {
  value: OrderType;
  onChange: (type: OrderType) => void;
  disabled?: boolean;
}

// Picks whether an order is a purchase order or a sub-contract, as two cards
// side by side that say what each is for.
const OrderTypePicker = ({ value, onChange, disabled }: Props) => (
  <div
    role='radiogroup'
    aria-label='Order type'
    className='grid grid-cols-1 gap-3 sm:grid-cols-2'>
    {ORDER_TYPES.map(({ value: type, label, prefix, Icon, description }) => {
      const isSelected = value === type;
      return (
        <button
          key={type}
          type='button'
          role='radio'
          aria-checked={isSelected}
          disabled={disabled}
          onClick={() => onChange(type)}
          className={cn(
            "relative flex cursor-pointer items-start gap-3 rounded-xl border p-4 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500/40 disabled:cursor-not-allowed disabled:opacity-60",
            isSelected
              ? "border-emerald-500 bg-emerald-50/60 ring-1 ring-emerald-500"
              : "border-gray-200 bg-white hover:border-gray-300 hover:bg-gray-50",
          )}>
          <span
            className={cn(
              "flex size-9 shrink-0 items-center justify-center rounded-lg",
              isSelected
                ? "bg-emerald-600 text-white"
                : "bg-gray-100 text-gray-500",
            )}>
            <Icon className='size-4.5' />
          </span>
          <span className='min-w-0 flex-1 pr-6'>
            <span className='flex flex-wrap items-center gap-2'>
              <span className='text-sm font-semibold text-gray-900'>
                {label}
              </span>
              <span className='rounded border border-gray-200 bg-white px-1.5 font-mono text-[10px] font-medium leading-4 text-gray-500'>
                {prefix}
              </span>
            </span>
            <span className='mt-1 block text-xs leading-relaxed text-gray-500'>
              {description}
            </span>
          </span>
          {isSelected && (
            <CheckCircle2 className='absolute right-3 top-3 size-4.5 text-emerald-600' />
          )}
        </button>
      );
    })}
  </div>
);

export default OrderTypePicker;
