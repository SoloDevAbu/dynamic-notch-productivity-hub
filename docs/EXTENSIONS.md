# Local declarative widgets

Use Settings → Extensions. Install an example or select a JSON file up to 16 KiB. Review the declared capability and select Allow to enable it. Open the new item at the end of the widget navigation strip. Edit the name or values in Extensions. Disable to remove it from navigation or Remove to delete its configuration. Reinstalling requires a new grant.

```json
{"schema":1,"hub":2,"id":"office-time","name":"Office time","kind":"clock","permission":"time","items":["Europe/London","Asia/Tokyo"]}
```

All seven fields are required. Extra fields are invalid. IDs start with a lowercase ASCII letter and contain up to 31 lowercase letters, digits or hyphens. Names have up to 36 characters. Use 1–12 unique plain strings of at most 180 characters each. Avoid markup, URLs, control characters and double dots. Up to 16 packages are retained within the shared studio size limit.

| Kind | Permission | Item vocabulary |
| --- | --- | --- |
| clock | time | Time zones supported by Intl |
| countdown | time | One real date in YYYY-MM-DD format |
| quotes | text | Local quote strings |
| shortcuts | actions | note, reminder, calendar, tools, shelf, launcher, downloads, clipboard |
| system | metrics | cpu, memory, network, battery, disk, temperature, gpu |

See [all five examples](../examples/widgets). The permission is fixed by kind. The host owns every component, clock, action and metric. Platform or policy restrictions can make a value unavailable. Packages have no JavaScript, executable, archive, template expressions, IPC, path or URL loading. Configuration stays in the local preferences document. Invalid manifests are skipped on reload. Rendering errors are isolated in the widget panel. Remove a faulty widget through Settings. There is no marketplace, update channel or publisher verification.
