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
 * The header `ADDRESS_HEADER` should name, when `address`, what the server calls the
 * visitor's, belongs to something in between; null when it looks right. Every visitor
 * behind it otherwise counts as one.
 */
export function missingAddressHeader(address: string, headers: Headers): string | null {
  const seen = plain(address);
  // Cloudflare's own word for the visitor, where `x-forwarded-for` may end in Cloudflare
  const cloudflare = plain(headers.get('cf-connecting-ip') ?? '');
  if (cloudflare) return cloudflare === seen ? null : 'cf-connecting-ip';
  const forwarded = plain(headers.get('x-forwarded-for')?.split(',').at(-1) ?? '');
  const behindProxy = forwarded && forwarded !== seen && PRIVATE.some((range) => range.test(seen));
  return behindProxy ? 'x-forwarded-for' : null;
}
