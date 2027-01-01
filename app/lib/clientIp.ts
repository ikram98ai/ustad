import { BlockList, isIP } from "node:net";

// Set by server.ts on every request, over whatever the browser sent.
export const CLIENT_IP_HEADER = "x-ustad-client-ip";

const inside = new BlockList();
for (const [net, bits] of [
  ["10.0.0.0", 8],
  ["100.64.0.0", 10],
  ["127.0.0.0", 8],
  ["169.254.0.0", 16],
  ["172.16.0.0", 12],
  ["192.168.0.0", 16],
] as const)
  inside.addSubnet(net, bits);
inside.addAddress("::1", "ipv6");
inside.addSubnet("fc00::", 7, "ipv6");
inside.addSubnet("fe80::", 10, "ipv6");

// The address a request came from. Anyone can send an X-Forwarded-For header, so
// it's only read when the connection comes from a private address, which means a
// proxy of ours, and only from its right end, where our proxies add what they saw.
// PROXY_HOPS is how many proxies there are: 2 for a CDN and a platform's router.
export function clientIp(
  remoteAddress: string | undefined,
  forwardedFor: string | string[] | undefined,
  hops = Number(process.env.PROXY_HOPS) || 1
) {
  const remote = (remoteAddress ?? "").replace(/^::ffff:/, "");
  const family = isIP(remote);
  if (!family) return "unknown";
  if (!inside.check(remote, family === 6 ? "ipv6" : "ipv4")) return remote;
  const seen = String(forwardedFor ?? "")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
  const address = seen[seen.length - hops] ?? seen[0];
  return address && isIP(address) ? address : remote;
}
