export class AppError extends Error {
  constructor(
    message: string,
    public status = 400,
    public code = "bad_request",
    public details?: unknown,
  ) {
    super(message);
  }
}
export const notFound = (what: string) => new AppError(`${what} nije pronađen(a)`, 404, "not_found");
export const forbidden = (msg = "Nemaš pristup ovom resursu") => new AppError(msg, 403, "forbidden");
