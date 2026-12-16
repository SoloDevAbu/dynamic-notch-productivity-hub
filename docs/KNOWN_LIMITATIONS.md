# Release gates

1. **Distribution is on hold.** Owner approval, publisher and copyright metadata, final icon rights, legal text, notices and redistribution terms for dependencies, Apple SDKs and WebView2 remain open. Existing identifiers, icons and product name are retained. No signing credentials were used.
2. **Signatures are unverified.** SmartScreen or Gatekeeper can block these builds. Verify real Authenticode, timestamp, Developer ID, hardened runtime, notarization, stapling and quarantine behavior before distribution. Direct macOS distribution is the target. Private transparency APIs affect store eligibility.
3. **Hardware verification is open.** See [platform support](PLATFORM_SUPPORT.md) for device tests. Browser fixtures and hosted VMs cannot certify physical housing alignment, mixed-DPI hot-plug, Spaces, click-through, sleep or battery behavior.
4. **Privacy and recovery have limits.** There is no application-level encryption. Filtering can miss secrets. JSON recovery covers notes and completed sessions only. Save managed edits and preserve the full profile before changing versions. Recovery from filesystem damage, disk exhaustion and forced power loss needs additional fault testing.
5. **Performance scope is limited.** Linux virtual-display results do not represent laptop battery life or real Windows/macOS latency. Long-running CPU, memory and network observation is still required. Verify the installed package on a disconnected device without preinstalled prerequisites where applicable.

Do not publish, merge, tag, ship or begin subsequent features on the strength of automated checks alone.
