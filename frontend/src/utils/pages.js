// Public addresses. People share these links, so do not rename them.
export const PAGES = [
  { name: "MainPage", path: "/", label: "Home" },
  { name: "Members", path: "/members", label: "Members" },
  { name: "Publications", path: "/publications", label: "Publications" },
  { name: "Courses", path: "/courses", label: "Courses" },
  { name: "Gallery", path: "/gallery", label: "Gallery" },
];

const SITE_TITLE = "Hanyang Human-Centered Computing Lab";

export function pageFromPath(pathname) {
  const path = pathname.toLowerCase().replace(/\/+$/, "") || "/";
  return (PAGES.find((page) => page.path === path) || PAGES[0]).name;
}

export function pathOf(name) {
  return PAGES.find((page) => page.name === name).path;
}

export function titleOf(name) {
  const page = PAGES.find((item) => item.name === name);
  return page.path === "/" ? SITE_TITLE : `${page.label} | ${SITE_TITLE}`;
}
