// Carries the admin sidebar's click-toggled expanded state across
// AdminLayout remounts caused by section navigation.

let stickyExpanded = false;

export function rememberAdminSidebarExpanded(expanded: boolean): void {
  stickyExpanded = expanded;
}

export function getAdminSidebarExpanded(): boolean {
  return stickyExpanded;
}
