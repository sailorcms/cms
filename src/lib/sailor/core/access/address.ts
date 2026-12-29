/** Addresses inside a server or its network, where a proxy sits and visitors don't. */
const PRIVATE = [
  /^127\./,
  /^10\./,
  /^192\.168\./,
  /^172\.(1[6-9]|2\d|3[01])\./,
  /^169\.254\./,
  /^::1$/,
  /^f[cd][\da-f]{2}:/i,
  /^fe[89ab][\da-f]:/i
];

const plain = (address: string) => address.trim().replace(/^::ffff:/i, '');

/**
 * Whether the server takes its proxy for the visitor: `address`, what it calls the
 * visitor's, is a private one, and not the one the proxy says it forwards for. Every
 * visitor then has the same address, until `ADDRESS_HEADER` is set.
 */
export function isProxyAddress(address: string, forwardedFor: string | null): boolean {
  const visitor = plain(forwardedFor?.split(',').at(-1) ?? '');
  const seen = plain(address);
  return !!visitor && visitor !== seen && PRIVATE.some((range) => range.test(seen));
}
