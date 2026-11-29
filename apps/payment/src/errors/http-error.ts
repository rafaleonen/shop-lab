// Um Error com statusCode. O error handler global já faz
// `error.statusCode ?? 500`, então basta lançar isto de qualquer lugar.
export function httpError(statusCode: number, message: string) {
  return Object.assign(new Error(message), { statusCode });
}
