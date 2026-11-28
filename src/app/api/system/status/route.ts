import { NextResponse } from "next/server";
import { providerStatus } from "@/lib/util/env";

export async function GET() {
  return NextResponse.json(providerStatus());
}
