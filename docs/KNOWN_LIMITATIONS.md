# Release gates

1. **Distribution is on hold.** Owner approval, publisher and copyright metadata, final icon rights, legal text, notices and redistribution terms for dependencies, Apple SDKs and WebView2 remain open. Existing identifiers, icons and product name are retained. No signing credentials were used.
2. **Signatures are unverified.** SmartScreen or Gatekeeper can block these builds. Verify real Authenticode, timestamp, Developer ID, hardened runtime, notarization, stapling and quarantine behavior before distribution. Direct macOS distribution is the target. Private transparency APIs affect store eligibility.
3. **Hardware verification is open.** See [platform support](PLATFORM_SUPPORT.md) for device tests. Browser fixtures and hosted VMs cannot certify physical housing alignment, mixed-DPI hot-plug, Spaces, click-through, sleep or battery behavior.
4. **Privacy and recovery have limits.** There is no application-level encryption. Filtering can miss secrets. JSON recovery covers saved notes, completed focus sessions, planner records and lists. Clipboard history and managed files require separate protection. See [V2 recovery and release gates](READINESS.md). Save managed edits and preserve the full profile before changing versions. Recovery from filesystem damage, disk exhaustion and forced power loss needs additional fault testing.
5. **Performance scope is limited.** Linux virtual-display results do not represent laptop battery life or real Windows/macOS latency. Long-running CPU, memory and network observation is still required. Verify the installed package on a disconnected device without preinstalled prerequisites where applicable.

Do not publish, merge, tag, ship or begin subsequent features on the strength of automated checks alone.

## Quick File Tools

- Static images only, up to 36 megapixels, 16,384 pixels per axis and 160 MiB on disk. Decoder allocation limits do not cap total process RAM. Some extreme aspect ratios are refused. No AVIF or animation transcoding.
- Classic stored or DEFLATE ZIP and GZIP. No ZIP64, multipart, password-protected archives or TAR. Default unpacked limit 1,024 MiB and 5,000 entries. Creation also respects safety limits.
- Static PDFs up to 64 MiB of input and 1,000 pages. No rendering engine, encrypted documents, interactive forms, tagged pages or annotations. Image pages use JPEG. Page operations preserve page content within the supported subset and can lose document-level features.
- Cancellation is cooperative. An in-flight codec call must return first. A forced process exit may leave hidden .notch- staging files. Remove only verified leftovers after quitting. Output folders and job inputs must remain available. The optional cleanup preference releases selection handles. Partial output cleanup cannot be disabled.

## Phase 7 personal productivity

Calendar supports bounded single-frequency series and limited ICS exchange. Month and agenda results are capped. Narrow large searches. EventKit rows are read-only and do not schedule local alerts. Tasks and reminder delivery are local to the running application. Native task sync, privileged system switches and universal hardware brightness control are unavailable. OS links, calendar access, background delivery and power controls require hardware checks. Never test disruptive actions as part of unattended verification.

## Phase 8 studio

The app contains no media executables. A separately installed compatible kit is required. See [codec and distribution constraints](MULTIMEDIA.md). Codec security updates, commercial patent review, licensing attribution, real-device checks and platform signing remain release gates. WebM, MP3, Ogg and Opus encoding are unavailable. Workflows are sequential and leave earlier outputs on failure. Portable settings cover selected preferences only. Device bindings, launcher targets and recording permissions are excluded. Profiles share storage and permissions. Extensions support only the five approved component kinds.
