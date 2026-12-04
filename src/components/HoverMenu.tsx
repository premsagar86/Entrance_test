"use client";

import {
  createContext,
  forwardRef,
  useContext,
  useEffect,
  useRef,
  useState,
  type ButtonHTMLAttributes,
  type HTMLProps,
  type ReactNode,
} from "react";
import Link from "next/link";
import { ChevronDown, ChevronRight, type LucideIcon } from "lucide-react";
import {
  autoUpdate,
  flip,
  FloatingFocusManager,
  FloatingList,
  FloatingNode,
  FloatingPortal,
  FloatingTree,
  offset,
  safePolygon,
  shift,
  useClick,
  useDismiss,
  useFloating,
  useFloatingNodeId,
  useFloatingParentNodeId,
  useFloatingTree,
  useHover,
  useInteractions,
  useListItem,
  useListNavigation,
  useRole,
  useTypeahead,
  type Placement,
} from "@floating-ui/react";
import { AnimatePresence, motion } from "motion/react";
import { SPRING_UI } from "@/components/motion";

const MenuContext = createContext<{
  getItemProps: (userProps?: HTMLProps<HTMLElement>) => Record<string, unknown>;
  activeIndex: number | null;
  setActiveIndex: React.Dispatch<React.SetStateAction<number | null>>;
  isOpen: boolean;
}>({
  getItemProps: () => ({}),
  activeIndex: null,
  setActiveIndex: () => {},
  isOpen: false,
});

interface HoverMenuProps {
  label: ReactNode;
  icon?: LucideIcon;
  children?: ReactNode;
  placement?: Placement;
  className?: string;
  compact?: boolean;
}

const MenuComponent = forwardRef<HTMLButtonElement, HoverMenuProps & ButtonHTMLAttributes<HTMLButtonElement>>(
  function MenuComponent({ children, label, icon: Icon, placement, className = "", compact, ...props }, forwardedRef) {
    const [isOpen, setIsOpen] = useState(false);
    const [activeIndex, setActiveIndex] = useState<number | null>(null);

    const elementsRef = useRef<Array<HTMLElement | null>>([]);
    const labelsRef = useRef<Array<string | null>>([]);
    const parent = useContext(MenuContext);

    const tree = useFloatingTree();
    const nodeId = useFloatingNodeId();
    const parentId = useFloatingParentNodeId();
    const item = useListItem();
    const isNested = parentId !== null;

    const { floatingStyles, refs, context } = useFloating<HTMLButtonElement>({
      nodeId,
      open: isOpen,
      onOpenChange: setIsOpen,
      placement: placement ?? (isNested ? "right-start" : "bottom-start"),
      middleware: [
        offset({ mainAxis: isNested ? 6 : 8, alignmentAxis: isNested ? -4 : 0 }),
        flip(),
        shift({ padding: 8 }),
      ],
      whileElementsMounted: autoUpdate,
    });

    // safePolygon prevents switching/closing when moving diagonally from parent item into open submenu.
    // blockPointerEvents: false ensures input on the rest of the page is never blocked.
    const hover = useHover(context, {
      enabled: true,
      delay: { open: isNested ? 45 : 70, close: 140 },
      handleClose: safePolygon({ blockPointerEvents: false, buffer: 2 }),
    });
    const click = useClick(context, {
      event: "mousedown",
      toggle: !isNested,
      ignoreMouse: isNested,
    });
    const role = useRole(context, { role: "menu" });
    const dismiss = useDismiss(context, { bubbles: true });
    const listNavigation = useListNavigation(context, {
      listRef: elementsRef,
      activeIndex,
      nested: isNested,
      onNavigate: setActiveIndex,
    });
    const typeahead = useTypeahead(context, {
      listRef: labelsRef,
      onMatch: isOpen ? setActiveIndex : undefined,
      activeIndex,
    });

    const { getReferenceProps, getFloatingProps, getItemProps } = useInteractions([
      hover,
      click,
      role,
      dismiss,
      listNavigation,
      typeahead,
    ]);

    useEffect(() => {
      if (!tree) return;
      const onTreeClick = () => setIsOpen(false);
      const onSubOpen = (event: { nodeId: string; parentId: string }) => {
        if (event.nodeId !== nodeId && event.parentId === parentId) setIsOpen(false);
      };
      tree.events.on("click", onTreeClick);
      tree.events.on("menuopen", onSubOpen);
      return () => {
        tree.events.off("click", onTreeClick);
        tree.events.off("menuopen", onSubOpen);
      };
    }, [tree, nodeId, parentId]);

    useEffect(() => {
      if (isOpen && tree) {
        tree.events.emit("menuopen", { parentId, nodeId });
      }
    }, [tree, isOpen, nodeId, parentId]);

  const setRef = (node: HTMLButtonElement | null) => {
    refs.setReference(node);
    item.ref(node);
    if (typeof forwardedRef === "function") forwardedRef(node);
    else if (forwardedRef) forwardedRef.current = node;
  };
  const itemProps = isNested
    ? parent.getItemProps({
        onFocus() {
          setActiveIndex(null);
        },
      })
    : {};

  return (
    <FloatingNode id={nodeId}>
      <button
        ref={setRef}
        type="button"
        role={isNested ? "menuitem" : undefined}
        tabIndex={isNested ? (parent.activeIndex === item.index ? 0 : -1) : 0}
        aria-expanded={isOpen}
        aria-haspopup="menu"
        {...getReferenceProps({
          ...itemProps,
          ...props,
          className: isNested
            ? `flex w-full items-center justify-between gap-3 rounded-lg px-3 py-2 text-left text-sm font-medium transition-colors ${
                isOpen || parent.activeIndex === item.index
                  ? "bg-brand-50 text-brand-700"
                  : "text-slate-700 hover:bg-slate-100"
              } ${className}`
            : className,
        })}
      >
        <span className="flex items-center gap-2 truncate">
          {Icon && <Icon className="h-4 w-4 shrink-0" />}
          {!compact && <span className="truncate">{label}</span>}
        </span>
        {isNested ? (
          <ChevronRight className="h-3.5 w-3.5 shrink-0 text-slate-400" />
        ) : (
          !compact && (
            <ChevronDown
              className={`h-3.5 w-3.5 shrink-0 text-slate-400 transition-transform duration-150 ${isOpen ? "rotate-180" : ""}`}
            />
          )
        )}
      </button>

      <MenuContext.Provider value={{ activeIndex, setActiveIndex, getItemProps, isOpen }}>
        <FloatingList elementsRef={elementsRef} labelsRef={labelsRef}>
          <FloatingPortal>
            <AnimatePresence>
              {isOpen && (
                <FloatingFocusManager context={context} modal={false} initialFocus={isNested ? -1 : 0} returnFocus={!isNested}>
                  <div
                    ref={(el) => refs.setFloating(el)}
                    style={floatingStyles}
                    {...getFloatingProps()}
                    className="z-[70] outline-none"
                  >
                      <motion.div
                        initial={{ opacity: 0, scale: 0.95, x: isNested ? -6 : 0, y: isNested ? 0 : -6 }}
                        animate={{ opacity: 1, scale: 1, x: 0, y: 0 }}
                        exit={{ opacity: 0, scale: 0.96, x: isNested ? -4 : 0, y: isNested ? 0 : -4, pointerEvents: "none" }}
                        transition={SPRING_UI}
                        className="min-w-[200px] max-w-[calc(100vw-1rem)] rounded-xl border border-slate-200/90 bg-white/95 p-1.5 shadow-[0_18px_40px_-14px_rgba(15,23,42,0.28)] backdrop-blur-md"
                      >
                        {children}
                      </motion.div>
                    </div>
                  </FloatingFocusManager>
                )}
              </AnimatePresence>
            </FloatingPortal>
          </FloatingList>
        </MenuContext.Provider>
      </FloatingNode>
    );
  },
);

/** Hoverable dropdown menu with diagonal-safe nested submenus (`safePolygon`). */
export const HoverMenu = forwardRef<HTMLButtonElement, HoverMenuProps & ButtonHTMLAttributes<HTMLButtonElement>>(
  function HoverMenu(props, ref) {
    const parentId = useFloatingParentNodeId();
    if (parentId === null) {
      return (
        <FloatingTree>
          <MenuComponent {...props} ref={ref} />
        </FloatingTree>
      );
    }
    return <MenuComponent {...props} ref={ref} />;
  },
);

export function HoverMenuItem({
  label,
  href,
  icon: Icon,
  onSelect,
}: {
  label: string;
  href?: string;
  icon?: LucideIcon;
  onSelect?: () => void;
}) {
  const menu = useContext(MenuContext);
  const item = useListItem({ label });
  const tree = useFloatingTree();
  const isActive = item.index === menu.activeIndex;
  const cls = `flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-left text-sm transition-colors ${
    isActive ? "bg-brand-50 text-brand-700" : "text-slate-700 hover:bg-slate-100"
  }`;

  const itemProps = menu.getItemProps({
    onClick() {
      onSelect?.();
      tree?.events.emit("click");
    },
  });

  if (href) {
    return (
      <Link
        ref={(el) => item.ref(el)}
        href={href}
        role="menuitem"
        tabIndex={isActive ? 0 : -1}
        className={cls}
        {...(itemProps as Record<string, unknown>)}
      >
        {Icon && <Icon className="h-4 w-4 shrink-0 text-slate-400" />}
        <span>{label}</span>
      </Link>
    );
  }

  return (
    <button
      ref={(el) => item.ref(el)}
      type="button"
      role="menuitem"
      tabIndex={isActive ? 0 : -1}
      className={cls}
      {...(itemProps as Record<string, unknown>)}
    >
      {Icon && <Icon className="h-4 w-4 shrink-0 text-slate-400" />}
      <span>{label}</span>
    </button>
  );
}
