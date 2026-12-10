import type { MapLocation } from "../../supabase/functions/_shared/location.ts";
import { captureAccountGuard } from "../lib/accountStorage";
import { getSupabaseClient } from "../lib/supabase";

export type RideApp = "UberX" | "inDrive" | "DiDi Express";
export function isRideApp(source: string): source is RideApp {
  return source === "UberX" || source === "inDrive" || source === "DiDi Express";
}

export interface FareObservation {
  id: string;
  amount_cop: number;
  included: boolean;
  observed_at: string;
}

export interface FareRoute {
  provider: RideApp;
  from: MapLocation;
  to: MapLocation;
}

export const fareHistoryMinimum = 3;
export const fareHistoryDays = 90;
const fareTable = "transport_fare_observations";

export interface FareHistoryPage {
  count: number;
  average: number | null;
  total: number;
  hasMore: boolean;
  rows: FareObservation[];
}

function requireClient() {
  const client = getSupabaseClient();
  if (!client) throw new Error("Sin conexión con SIGGY.");
  return client;
}

function routeArguments({ provider, from, to }: FareRoute) {
  return { p_provider: provider, p_origin_lat: from.latitude, p_origin_lng: from.longitude,
    p_destination_lat: to.latitude, p_destination_lng: to.longitude };
}

export async function readFareHistory(route: FareRoute, page: number, signal: AbortSignal): Promise<FareHistoryPage> {
  const verifyAccount = captureAccountGuard();
  const { data, error } = await requireClient().rpc("get_transport_fare_history", {
    ...routeArguments(route), p_page: page,
  }).abortSignal(signal);
  verifyAccount();
  if (error) throw error;
  return data;
}

export async function recordFare(route: FareRoute, amount: number, included: boolean) {
  const verifyAccount = captureAccountGuard();
  const { data, error } = await requireClient().rpc("record_transport_fare", {
    ...routeArguments(route), p_amount_cop: amount, p_included: included,
  });
  verifyAccount();
  if (error) throw error;
  return data === true;
}

export async function setFareIncluded(id: string, included: boolean) {
  const verifyAccount = captureAccountGuard();
  const { data, error } = await requireClient().from(fareTable).update({ included }).eq("id", id).select("included").single();
  verifyAccount();
  if (error) throw error;
  return data.included === true;
}
