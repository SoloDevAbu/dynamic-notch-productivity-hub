# Local media tools

The application installer contains zero codec binaries. Use a separately built, trusted kit for media jobs. The app never downloads executables and never searches PATH. Missing tools, unsupported streams and missing encoders fail explicitly. This is a dependency for both audio and video.

## Internal build

Run `bash scripts/media-kit.sh /absolute/new-build-directory` with Git, Make and a native C toolchain (MinGW64 shell on Windows, Apple command line tools on Mac). Building needs source access. The script checks the upstream FFmpeg n8.1.4 commit, disables network, automatic external library detection, GPL, version 3 and nonfree code and selects only the listed formats, protocols and filters. Review `ffmpeg -L`, `-buildconf`, `-protocols`, `-encoders`, linked runtime libraries and the source license files for the target. Use up-to-date security patches before processing untrusted media.

For internal validation install the two executables from kit/bin in an administrator-controlled directory readable by the application. Keep both binaries together. Do not grant the app administrator rights.

- Windows uses C:\Program Files\Dynamic Notch Media\bin
- macOS uses /Library/Application Support/Dynamic Notch Media/bin
- Linux development uses /opt/dynamic-notch-media/bin

Tests alone support NOTCH_TEST_MEDIA pointing at the absolute kit/bin directory. Use generated fixtures. The decoder never accepts a network URL or playlist. Test sources use lavfi. Production job arguments come from checked scalar fields and opaque file handles. No command or filter expressions are accepted. Streams are decoded by a separate process with a shared decoder permit, per-codec thread limits, an individual allocation ceiling, a bounded metadata pipe and progress coalescing. The allocation ceiling does not bound total RSS. Cancellation kills and reaps the child before dropping staging files. Forced OS termination can interrupt cleanup.

## Compatibility

Open Quick File Tools and choose local files of the same type. Choose a preset, a start offset and a length in seconds (zero uses the remaining clip). Output is new. Run playback through the default player. Choose Reveal or drag an output from history. Target sizes are approximate and actual sizes depend on content.

MOV, MP4, AVI, MKV and WebM inputs depend on the selected decoders. These include MPEG-4 Part 2, H.264, HEVC, MJPEG, ProRes, VP8 and VP9. Output containers are MP4, MOV, AVI and MKV using MPEG-4 Part 2 with optional AAC, animated GIF, BMP still or M4A audio. WebM encoding is unavailable in this kit. Optional H.264 requests Media Foundation or VideoToolbox through the kit. OS policy, container support, drivers and hardware determine availability. Software presets are the default. The kit avoids multiple independent native pipelines with incompatible filters and cancellation.

## Distribution review

FFmpeg's LICENSE.md and COPYING.LGPLv2.1 describe the selected LGPL-2.1-or-later configuration. Keep the tools as independent programs. Do not distribute any kit until its exact binaries, configuration, dependencies, copyright notices, license text, corresponding sources, build scripts, modifications, replacement and reverse engineering rights and any platform signing obligations have been reviewed. Codec patents and territorial licensing for AVC, HEVC, MPEG-4 and AAC are separate from copyright permissions. Native hardware APIs do not settle these rights. No legal clearance is asserted. Review upstream advisories for the pinned source independently of the application's lockfile audits.

## Audio

Choose WAV (PCM 16 bit), FLAC, M4A or AAC. Mono and stereo conversion, sample rates, gain, single-pass loudness normalization and fades use the same engine. Merge 2–16 clips in selection order. Start trims each clip and length caps the combined output. MP3, Ogg Vorbis and Opus are input-only. Actual playback depends on OS associations. Symphonia (MPL-2.0), Hound and Rubato would duplicate decoding, WAV or resampling work and are not installed.

Run the release studio_benchmark test with NOTCH_TEST_MEDIA. The extended 1 GB MP4 includes sparse ISO free space to test seeking and large offsets. It contains two seconds of 4K frames. The one-hour generated sine wave tests sustained audio processing. Measurements sample the encoder process at roughly 40 ms intervals. Peaks and CPU time are lower bounds. Hardware acceleration stays unverified on virtual runners.
