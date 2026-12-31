// Thrown by local route modules in place of Express's res.status(x).json().
// Caught at the api.js boundary and rethrown as a plain Error with the same
// message, so components see the exact same error contract in local mode as
// they do talking to the real server.
export class LocalApiError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}
