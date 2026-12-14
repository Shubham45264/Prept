import { NextResponse } from "next/server";

export async function GET() {
  return NextResponse.json(
    {
      status: "ok",
      service: "prept",
      timestamp: new Date().toISOString(),
    },
    { status: 200 }
  );
}
