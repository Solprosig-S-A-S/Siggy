// Only APIs provided by Supabase Edge's Deno runtime. Browser/library types come from their packages.
declare namespace Deno {
  const env: {
    get(key: string): string | undefined;
    set(key: string, value: string): void;
    toObject(): Record<string, string>;
  };
  function serve(handler: (request: Request) => Response | Promise<Response>): void;
}
declare module "https://esm.sh/@supabase/supabase-js@2.45.4" {
  export { createClient } from "@supabase/supabase-js";
  export type { SupabaseClient } from "@supabase/supabase-js";
}
declare module "https://esm.sh/zod@4.6.7" {
  export { z } from "zod";
}
declare module "https://deno.land/std@0.224.0/http/server.ts" {
  export function serve(handler: (request: Request) => Response | Promise<Response>): void;
}
