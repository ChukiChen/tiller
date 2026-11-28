export class TillerError extends Error {
  readonly code: string;
  readonly status?: number;

  constructor(code: string, message: string, status?: number) {
    super(message);
    this.name = 'TillerError';
    this.code = code;
    if (status !== undefined) this.status = status;
  }
}

export function fail(code: string, message: string, status?: number): never {
  throw new TillerError(code, message, status);
}
