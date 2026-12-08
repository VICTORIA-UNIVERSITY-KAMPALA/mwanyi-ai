import { defineCloudflareConfig } from "@opennextjs/cloudflare";

// Defaults only: no cache bucket. The app keeps its data on the device, so the server renders little.
export default defineCloudflareConfig();
