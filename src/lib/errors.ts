export class AppError extends Error {
  constructor(
    public readonly code: string,
    message: string,
    public readonly status = 400,
  ) {
    super(message);
    this.name = "AppError";
  }
}

export function toErrorBody(err: unknown): { code: string; message: string; status: number } {
  if (err instanceof AppError) return { code: err.code, message: err.message, status: err.status };
  return {
    code: "INTERNAL",
    message: err instanceof Error ? err.message : "Unexpected error",
    status: 500,
  };
}
