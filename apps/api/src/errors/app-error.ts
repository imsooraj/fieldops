export class AppError extends Error {
  public readonly statusCode: number;
  public readonly code: string;
  public readonly errors?: Record<string, string[]>;

  constructor(
    message: string,
    statusCode: number,
    code: string,
    errors?: Record<string, string[]>
  ) {
    super(message);

    this.name = "AppError";
    this.statusCode = statusCode;
    this.code = code;
    this.errors = errors;

    Object.setPrototypeOf(this, new.target.prototype);
  }
}

export const notFound = (entity: string) =>
  new AppError(
    `${entity} not found`,
    404,
    `${entity.toUpperCase().replaceAll(" ", "_")}_NOT_FOUND`
  );
