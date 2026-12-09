/** An error the unlock service reports to the caller as a status and a sentence. */
export class ServiceError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}
