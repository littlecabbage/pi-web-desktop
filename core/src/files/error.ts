export class FileError extends Error {
  readonly status: 400 | 403 | 404 | 409 | 413;

  constructor(status: FileError["status"], message: string) {
    super(message);
    this.status = status;
  }
}
