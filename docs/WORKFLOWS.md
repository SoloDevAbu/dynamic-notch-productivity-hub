# Local workflows

Create or duplicate in Settings → Workflows. Name the workflow, pick operations from the menus, fill their parameters and move steps with the arrows. Save enables the global key menu. Assign a free digit for Control (Command on Mac) + Alt/Option + Shift. Keyboard conflicts can prevent registration.

Run a saved workflow or template in Quick Actions → Workflows. File workflows ask for input. Alternatively choose Drop to run and drop one batch on the notch within 60 seconds while Quick Actions is selected. A drop follows the normal shelf intake policy. Cancel disarms the target or stops the current file job. Closing the widget does not stop a running sequence. Keep the application open until it finishes.

## Supported pipelines

- Resize to fit, Convert and Compress take images. Conversion to WebP followed by compression keeps WebP. Lossless formats can yield little or no saving. Compress otherwise targets JPEG.
- Video takes video, including GIF output as an image. Extract audio accepts a video and produces audio for Convert audio. Both need the [local kit](MULTIMEDIA.md).
- Create ZIP accepts compatible files. Add to shelf and Reveal output are terminal actions. Reveal uses the first result. Each file step produces a new file beside the input. Pick a writable location with space for intermediates.
- Create note, Create reminder, Start focus, Enable Do Not Disturb and Open launcher item form a separate group without file inputs. Choose a saved launcher target locally. Focus, quiet mode and launcher actions require confirmation of the sequence. Finish an existing timer first. DND is local to Dynamic Notch.

## Developer contract

The model in `src/studio/model.ts` validates up to 40 workflows of 1–12 steps. An action is an op and a bounded string value. Add a typed choice, parameter control, input and output checks and a runner adapter together. Invalid steps, recursive calls, shell text as commands, arbitrary paths, raw filters, deletion, lock and sleep are outside this grammar. Test ordering, error and cancellation paths before adding any operation.

One sequence runs at a time in the main webview. The first step resolves up to 100 handles from the existing picker or drop. Subsequent jobs use outputs of an existing completed job through the Rust queue. The runner subscribes to completion events and checks current status to catch fast jobs. Failures stop later steps. Completed actions and intermediate outputs remain. Review recent runs in Settings (30 entries) and individual file results under Jobs. No automatic retry or unattended trigger runs on import or startup.
