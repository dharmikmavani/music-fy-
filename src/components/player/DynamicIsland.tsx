// Fake in-app black notch intentionally removed per user request.
// Native OS notch / Dynamic Island integration runs at the OS hardware cutout layer via `src/lib/nativeNotch.ts`.
export function DynamicIsland() {
  return null
}
