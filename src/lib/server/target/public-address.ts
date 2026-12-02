import { BlockList, isIP } from 'node:net';

// IANA special-purpose IPv4 registry, plus multicast. The /24 entries also
// cover their more-specific protocol assignments, including anycast exceptions.
// https://www.iana.org/assignments/iana-ipv4-special-registry
const specialIpv4 = new BlockList();
const ipv4Subnets = [
  ['0.0.0.0', 8],
  ['10.0.0.0', 8],
  ['100.64.0.0', 10],
  ['127.0.0.0', 8],
  ['169.254.0.0', 16],
  ['172.16.0.0', 12],
  ['192.0.0.0', 24],
  ['192.0.2.0', 24],
  ['192.31.196.0', 24],
  ['192.52.193.0', 24],
  ['192.88.99.0', 24],
  ['192.168.0.0', 16],
  ['192.175.48.0', 24],
  ['198.18.0.0', 15],
  ['198.51.100.0', 24],
  ['203.0.113.0', 24],
  ['224.0.0.0', 4],
  ['240.0.0.0', 4],
] as const;

for (const [network, prefix] of ipv4Subnets) {
  specialIpv4.addSubnet(network, prefix, 'ipv4');
}

// Azure WireServer uses a platform-local address outside the IANA special ranges.
// https://learn.microsoft.com/en-us/azure/virtual-network/what-is-ip-address-168-63-129-16
specialIpv4.addAddress('168.63.129.16', 'ipv4');

// Accept only the current IPv6 global-unicast address space and subtract
// special IANA allocations inside it. Excluding the rest also excludes mapped,
// translated, local, link-local, multicast, and unspecified addresses.
// https://www.iana.org/assignments/iana-ipv6-special-registry
const globalIpv6 = new BlockList();
globalIpv6.addSubnet('2000::', 3, 'ipv6');

const specialIpv6 = new BlockList();
const ipv6Subnets = [
  ['2001::', 23],
  ['2001:db8::', 32],
  ['2002::', 16],
  ['2620:4f:8000::', 48],
  ['3ffe::', 16], // Former 6bone allocation.
  ['3fff::', 20],
] as const;

for (const [network, prefix] of ipv6Subnets) {
  specialIpv6.addSubnet(network, prefix, 'ipv6');
}

export function classifyAddress(
  address: unknown,
  family: 4 | 6,
): 'public' | 'non_public' | 'invalid' {
  if (typeof address !== 'string' || address.includes('%') || isIP(address) !== family) {
    return 'invalid';
  }

  const nonPublic = family === 4
    ? specialIpv4.check(address, 'ipv4')
    : !globalIpv6.check(address, 'ipv6') || specialIpv6.check(address, 'ipv6');

  return nonPublic ? 'non_public' : 'public';
}
