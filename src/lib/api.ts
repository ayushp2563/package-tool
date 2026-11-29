import { NextResponse } from "next/server";
import { toErrorBody } from "./errors";

export function ok<T>(data: T, status = 200) {
  return NextResponse.json(data, { status, headers: { "cache-control": "no-store" } });
}

export function fail(err: unknown) {
  const { status, ...error } = toErrorBody(err);
  return NextResponse.json({ error }, { status, headers: { "cache-control": "no-store" } });
}
