# Profiles and portable preferences

Use Settings → Profiles or the profile menu in Quick Actions. Start from Personal, Work, Focus, Creative or Minimal. Create from current or duplicate any preset. Switch into a custom profile to edit it through ordinary settings. Switch away before deleting it. Up to 25 profiles include the five built-ins. Profile shortcut digits are global and share the same chord pool as workflows.

The outgoing snapshot includes the built-in widget layout, navigation, display dimensions and offsets, style, motion, activation, selected live and planner notification options, Quick Actions order and pins and workflow key assignments. Changes follow the active profile. A shortcut conflict or rejected preference update stops the switch. Existing local records, ongoing jobs, playback and timers stay shared. Profiles are workspaces within one account. They provide no data isolation. System access grants, installed widgets, startup, recording and monitoring permissions are shared.

## Move settings between machines

1. Select sections in Settings → Import & export. Export writes a new local JSON file. Check names, dates and widget text for sensitive material before sharing.
2. Pick the file and expand Review values. Version 2 has a 200,000-byte limit. Version 1 shell-only documents migrate on read. Unknown versions, incompatible settings or oversized collections are rejected.
3. Choose whether to keep or replace matching workflow, profile and extension IDs. The running profile is preserved as active. A matching active snapshot receives a fresh ID. Included shell, theme, widget and action sections replace their current values. Portable actions use built-in IDs. Additional locally registered actions remain available.
4. Choose Back up & apply. The app retains one previous shell configuration in before-import.json, validates and atomically replaces preferences.json. Restore pre-import settings returns to that snapshot. This also rolls back later preference edits. The next import replaces the recovery copy. Keep separate backups of personal records.

Imports never run a workflow. Imported or replaced widgets start disabled. Approve each permission locally. Shortcut keys, screen identifiers, external targets, launcher workflows and personal records stay out of exports. Note and reminder step titles reset to New idea. Profiles include their own layout, appearance and quick preferences even if the matching top-level section is unselected.
