const key = document.querySelector("#key");
const status = document.querySelector("#status");
const providerSelect = document.querySelector("#provider");
const originInput = document.querySelector("#origin");
const navNotice = document.querySelector("#navNotice");
for (const provider of globalThis.HUB_PROVIDERS) {
  const option = document.createElement("option");
  option.value = provider.id;
  option.textContent = provider.label;
  providerSelect.append(option);
}

async function refresh() {
  const saved = await chrome.storage.local.get(["syncKey", "syncStatus", "providerOrigins"]);
  key.value = saved.syncKey || "";
  originInput.value = saved.providerOrigins?.[providerSelect.value] || "";
  const provider = globalThis.HUB_PROVIDERS.find(p => p.id === providerSelect.value);
  originInput.hidden = !provider?.customOrigin;
  // #87: a navigated provider (indexFile+pageFile) moves this tab through
  // every course's assessments list page in turn - say so up front rather
  // than surprising the student mid-sync.
  navNotice.hidden = !provider?.indexFile;
  status.textContent = saved.syncStatus || "Sign in to the selected provider, then sync.";
}
providerSelect.addEventListener("change", refresh);

document.querySelector("#save").addEventListener("click", async () => {
  await chrome.storage.local.set({syncKey: key.value.trim()});
  status.textContent = "Sync key saved on this browser.";
});
// Pure so it's unit-testable without a DOM (matches the rest of this repo's
// "logic gets a test" standard) - given whatever a student typed, returns a
// real https:// origin or null. A wildcard hostname (e.g. "https://*" or
// "https://*.ubc.ca") survives the URL parser as origin "https://*" /
// "https://*.ubc.ca" verbatim - that string would otherwise go straight into
// chrome.permissions.request as an origin *pattern*, requesting every HTTPS
// site (or every ubc.ca subdomain) instead of the one site the student
// actually typed. Require a real dotted hostname, no wildcard, no port.
function parseCustomOrigin(value) {
  try {
    const parsed = new URL(value);
    if (parsed.protocol !== "https:" || parsed.username || parsed.password || parsed.search || parsed.hash) return null;
    if (!/^[a-z0-9-]+(\.[a-z0-9-]+)+$/i.test(parsed.hostname) || parsed.port) return null;
    return parsed.origin;
  } catch {
    return null;
  }
}

document.querySelector("#sync").addEventListener("click", async () => {
  status.textContent = "Starting sync…";
  const provider = globalThis.HUB_PROVIDERS.find(p => p.id === providerSelect.value);
  if (provider.customOrigin) {
    const origin = parseCustomOrigin(originInput.value);
    if (!origin) {
      status.textContent = "Enter the HTTPS address of your provider site.";
      return;
    }
    const granted = await chrome.permissions.request({origins: [`${origin}/*`]});
    if (!granted) {
      status.textContent = "Site access was not granted.";
      return;
    }
    const {providerOrigins = {}} = await chrome.storage.local.get("providerOrigins");
    providerOrigins[provider.id] = origin;
    await chrome.storage.local.set({providerOrigins});
  }
  const result = await chrome.runtime.sendMessage({type: "SYNC_NOW", provider: providerSelect.value});
  if (!result?.ok) status.textContent = result?.error || "Could not start sync";
  else setTimeout(refresh, 1000);
});
refresh();
