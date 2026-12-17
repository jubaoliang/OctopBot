/**
 * Same gate as the Octop server and web Control → Remote Desktop: admins,
 * and anyone holding the `desktop` permission, may open the host stream.
 */

export interface DesktopViewer {
  role?: string | null;
  permissions?: readonly string[] | null;
}

export function canUseRemoteDesktop(user: DesktopViewer | null | undefined): boolean {
  if (!user) {
    return false;
  }
  if (user.role === 'admin') {
    return true;
  }
  return (user.permissions ?? []).includes('desktop');
}
