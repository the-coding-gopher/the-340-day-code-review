import { serve } from "inngest/next";
import { inngest } from "@/src/client";
import { functions } from "@/src/functions";

export const maxDuration = 60;
export const { GET, POST, PUT } = serve({ client: inngest, functions });
