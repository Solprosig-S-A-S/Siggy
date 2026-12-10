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
const maxCoordinateDifference = 0.002;
const fareTable = "transport_fare_observations";

function fareHistoryClient() {
  const client = getSupabaseClient();
  if (!client) throw new Error("Sin conexión con SIGGY.");
  return client.from(fareTable);
}

export function meanFare(rows: FareObservation[]) {
  const prices = rows.filter(row => row.included);
  const average = prices.length >= fareHistoryMinimum
    ? Math.round(prices.reduce((sum, row) => sum + row.amount_cop, 0) / prices.length) : null;
  return { count: prices.length, average };
}

export async function readFareHistory({ provider, from, to }: FareRoute, signal?: AbortSignal): Promise<FareObservation[]> {
  const verifyAccount = captureAccountGuard();
  const date = new Date(Date.now() - fareHistoryDays * 86_400_000).toISOString();
  const endpointSeparation = Math.max(Math.abs(from.latitude - to.latitude), Math.abs(from.longitude - to.longitude));
  const tolerance = Math.min(maxCoordinateDifference, endpointSeparation / 3);
  const query = fareHistoryClient().select("id, amount_cop, included, observed_at")
    .eq("provider", provider).gte("observed_at", date)
    .gte("origin_lat", from.latitude - tolerance).lte("origin_lat", from.latitude + tolerance)
    .gte("origin_lng", from.longitude - tolerance).lte("origin_lng", from.longitude + tolerance)
    .gte("destination_lat", to.latitude - tolerance).lte("destination_lat", to.latitude + tolerance)
    .gte("destination_lng", to.longitude - tolerance).lte("destination_lng", to.longitude + tolerance)
    .order("observed_at", { ascending: false }).order("id").limit(50);
  const { data, error } = await (signal ? query.abortSignal(signal) : query);
  verifyAccount();
  if (error) throw error;
  return data ?? [];
}

export async function recordFare({ provider, from, to }: FareRoute, id: string, amount: number, included: boolean) {
  const verifyAccount = captureAccountGuard();
  const { error } = await fareHistoryClient().upsert({
    id, provider,
    origin_lat: from.latitude, origin_lng: from.longitude,
    destination_lat: to.latitude, destination_lng: to.longitude,
    amount_cop: amount, included,
  }, { onConflict: "id", ignoreDuplicates: true });
  verifyAccount();
  if (error) throw error;
}

export async function setFareIncluded(id: string, included: boolean) {
  const verifyAccount = captureAccountGuard();
  const { data, error } = await fareHistoryClient().update({ included }).eq("id", id).select("included").single();
  verifyAccount();
  if (error) throw error;
  return data.included === true;
}
