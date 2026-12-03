"use client";
import React from "react";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { cn } from "@/lib/utils";
import type { ColumnInfo } from "./developer-types";

// The value "empty" stands for in a select, which can't hold null.
const EMPTY = "__empty__";

// A stored value as the text a field starts with.
export const toFieldText = (column: ColumnInfo, value: unknown): string => {
  if (value === null || value === undefined) return "";
  if (column.kind === "json") return JSON.stringify(value, null, 2);
  if (column.kind === "date" && typeof value === "string") {
    // An ISO time shows as the local date and time a datetime field takes.
    const date = new Date(value);
    if (!Number.isNaN(date.getTime()) && value.includes("T")) {
      const local = new Date(
        date.getTime() - date.getTimezoneOffset() * 60_000,
      );
      return local.toISOString().slice(0, 16);
    }
  }
  return String(value);
};

// A field's text as the value sent: empty as null, and a local date and time
// as ISO, so the server reads it in the right time zone.
export const fromFieldText = (column: ColumnInfo, text: string): unknown => {
  if (text === "") return null;
  if (column.kind === "date" && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(text)) {
    return new Date(text).toISOString();
  }
  return text;
};

// A field fitting the column: a list for set values and yes or no, a date
// field, a box for JSON and long text, and a number or text field otherwise.
const ValueInput = ({
  column,
  value,
  onChange,
  id,
  className,
}: {
  column: ColumnInfo;
  value: string;
  onChange: (value: string) => void;
  id?: string;
  className?: string;
}) => {
  if (column.kind === "enum" || column.kind === "boolean") {
    const options =
      column.kind === "boolean" ? ["true", "false"] : (column.enumValues ?? []);
    return (
      <Select
        value={value === "" ? EMPTY : value}
        onValueChange={(next) => onChange(next === EMPTY ? "" : next)}>
        <SelectTrigger
          id={id}
          className={cn("h-9 w-full bg-white", className)}>
          <SelectValue placeholder='Choose a value' />
        </SelectTrigger>
        <SelectContent>
          {column.nullable && (
            <SelectItem value={EMPTY}>
              <span className='text-gray-400'>Empty (null)</span>
            </SelectItem>
          )}
          {options.map((option) => (
            <SelectItem
              key={option}
              value={option}>
              {option}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    );
  }

  if (column.kind === "json" || column.kind === "text") {
    return (
      <Textarea
        id={id}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        rows={column.kind === "json" ? 5 : 3}
        placeholder={column.nullable ? "Empty (null)" : undefined}
        className={cn(
          "bg-white",
          column.kind === "json" && "font-mono text-xs",
          className,
        )}
      />
    );
  }

  const isDateTime =
    column.kind === "date" && (value === "" || value.includes("T"));
  return (
    <Input
      id={id}
      type={
        column.kind === "number"
          ? "number"
          : column.kind === "date"
            ? isDateTime
              ? "datetime-local"
              : "date"
            : "text"
      }
      step={column.kind === "number" ? "any" : undefined}
      value={value}
      onChange={(event) => onChange(event.target.value)}
      placeholder={column.nullable ? "Empty (null)" : undefined}
      className={cn("h-9 bg-white", className)}
    />
  );
};

export default ValueInput;
