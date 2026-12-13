export function isSafeTrackingUrl(value) {
  if (
    typeof value !== "string" ||
    value.length > 2000 ||
    Array.from(value).some((character) => {
      const code = character.charCodeAt(0);
      return code <= 31 || (code >= 127 && code <= 159);
    })
  )
    return false;
  const text = value.trim();
  if (
    !/^https:\/\//i.test(text) ||
    /[\s\\]/.test(text) ||
    /%(?:0[0-9a-f]|1[0-9a-f]|7f)/i.test(text)
  )
    return false;
  try {
    const url = new URL(text);
    if (url.protocol !== "https:" || url.username || url.password) return false;
    const host = url.hostname.toLowerCase().replace(/\.$/, "");
    if (
      !host ||
      host === "localhost" ||
      /\.(?:localhost|local|localdomain|internal|intranet|lan|corp|home|home\.arpa)$/.test(
        host,
      )
    )
      return false;
    if (host.startsWith("[")) {
      // Restrict literal IPv6 to global-unicast-shaped addresses; no mapped/local literals.
      return (
        /^\[[23][0-9a-f]{0,3}:/.test(host) && !host.startsWith("[2001:db8:")
      );
    }
    if (/^\d+\.\d+\.\d+\.\d+$/.test(host)) {
      const [a, b] = host.split(".").map(Number);
      return !(
        a === 0 ||
        a === 10 ||
        a === 127 ||
        a >= 224 ||
        (a === 169 && b === 254) ||
        (a === 172 && b >= 16 && b <= 31) ||
        (a === 192 && (b === 168 || b === 0)) ||
        (a === 100 && b >= 64 && b <= 127) ||
        (a === 198 && (b === 18 || b === 19))
      );
    }
    return (
      host.includes(".") &&
      host
        .split(".")
        .every((label) => /^[a-z0-9](?:[a-z0-9-]*[a-z0-9])?$/.test(label))
    );
  } catch {
    return false;
  }
}
