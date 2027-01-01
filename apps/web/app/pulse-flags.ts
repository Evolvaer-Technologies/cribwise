export const pulseDiscoveryEnabled =
  process.env.NODE_ENV === "development" ||
  process.env.NEXT_PUBLIC_PULSE_DISCOVERY === "fixture";
