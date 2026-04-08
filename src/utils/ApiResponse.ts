type Meta = Record<string, unknown>;

export class ApiResponse<T = unknown> {
  readonly success = true; // ✅ static
  readonly message: string;
  readonly data: T | null;
  readonly meta?: Meta;

  constructor({
    data,
    message = "Success",
    meta,
  }: {
    data: T | null;
    message?: string;
    meta?: Meta;
  }) {
    this.message = message;
    this.data = data;

    if (meta !== undefined) {
      this.meta = meta;
    }
  }
}
