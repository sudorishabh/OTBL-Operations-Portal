import { z } from "zod";

import * as recordCodeSchemas from "./record-code.schema";

export type CodedRecordKind = z.output<
  typeof recordCodeSchemas.getNextCodeSchema
>["kind"];
