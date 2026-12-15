/**
 * macOS draws the window background (Liquid Glass or sidebar vibrancy) behind the
 * transparent page. The sidebar stays clear so the material shows through, the
 * traffic lights sit in its top band, and the content area stays opaque.
 */
export const nativeWindowStyles = {
  canvas: "in-[.mac-native-window]:bg-transparent",
  inspector: "in-[.mac-native-window]:bg-card",
  selectedNavigation:
    "in-[.mac-native-window]:bg-foreground/10 in-[.mac-native-window]:text-foreground",
  sidebar:
    "in-[.mac-native-window:not(.mac-opaque-window)]:bg-transparent in-[.mac-opaque-window]:bg-card in-[.mac-native-window]:pt-[52px] in-[.mac-native-window]:max-[861px]:bg-card",
  sidebarRail: "in-[.mac-native-window]:w-[78px]",
  // Below 861px the sidebar becomes a drawer, so the toolbar clears the traffic lights itself.
  toolbar:
    "in-[.mac-native-window]:bg-background in-[.mac-native-window]:backdrop-blur-none in-[.mac-native-window]:max-[861px]:pl-[84px]",
} as const;

/** The band beside the traffic lights; dragging it moves the window. */
export const TitlebarDragRegion = () => (
  <div
    aria-hidden="true"
    data-window-drag=""
    className="absolute inset-x-0 top-0 hidden h-[52px] in-[.mac-native-window]:block"
  />
);
