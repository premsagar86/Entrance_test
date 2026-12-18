export type Viewer = "STUDENT" | "ADMIN" | "SUPER_ADMIN" | null;

export function portalHref(viewer: Viewer) {
  return viewer === "SUPER_ADMIN" ? "/super-admin" : viewer === "ADMIN" ? "/admin" : "/dashboard";
}

export function portalLabel(viewer: Viewer) {
  return viewer === "SUPER_ADMIN" ? "Super admin dashboard" : viewer === "ADMIN" ? "Go to admin panel" : "Go to dashboard";
}
