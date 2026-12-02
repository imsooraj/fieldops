import { AnimatePresence, motion } from "framer-motion";
import { useEffect, useRef, useState } from "react";
import { Link, useLocation } from "react-router-dom";

import type { NavigationIconName, NavigationItem, NavigationSection } from "../app/navigation";
import ProfilePicture from "../components/ui/ProfilePicture";
import { ICONS, SECTION_ICONS, UI_ICONS } from "./navigation-icons";
import { isCurrent, type MenuSection } from "./navigation-model";
import { FADE, LIST, LIST_ITEM, SLIDE } from "./navigation-motion";

export function Icon({ name, path }: { name?: NavigationIconName; path?: string }) {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <path d={path ?? ICONS[name!]} />
    </svg>
  );
}

// Top menu: one pill per main category, opening its first page.
export function SectionTabs(props: { sections: MenuSection[]; active?: NavigationSection }) {
  return (
    // layoutRoot and layoutScroll: the bar is sticky and can scroll sideways.
    <motion.nav layoutRoot layoutScroll className="section-tabs" aria-label="Main categories">
      {props.sections.map((section) => {
        const active = section.name === props.active;

        return (
          <Link
            key={section.name}
            to={section.pages[0]!.path}
            className={`pill ${active ? "active" : ""}`}
            aria-current={active ? "true" : undefined}
          >
            {/* One highlight shared by all pills, so it glides to the chosen one. */}
            {active && (
              <motion.span layoutId="active-category" className="active-bg" transition={SLIDE} />
            )}
            <Icon path={SECTION_ICONS[section.name]} />
            <span>{section.name}</span>
          </Link>
        );
      })}
    </motion.nav>
  );
}

// A round sidebar entry. Its name appears beside it, or as a tip when collapsed.
export function RailLink({ item, group }: { item: NavigationItem; group: string }) {
  const { pathname } = useLocation();
  const active = isCurrent(item, pathname);

  return (
    <Link
      to={item.path}
      className={`rail-link ${active ? "active" : ""}`}
      aria-current={active ? "page" : undefined}
      aria-label={item.label}
      data-label={item.label}
    >
      <span className="circle">
        {active && (
          <motion.span layoutId={`active-page-${group}`} className="active-bg" transition={SLIDE} />
        )}
        <Icon name={item.icon} />
      </span>
      <span className="rail-text">{item.label}</span>
    </Link>
  );
}

// The chosen category's pages. Changing category fades one list into the next.
export function RailPages({ section }: { section?: MenuSection }) {
  return (
    <nav className="rail-pages" aria-label={section ? `${section.name} pages` : "Pages"}>
      <AnimatePresence mode="wait" initial={false}>
        {section && (
          <motion.div
            key={section.name}
            className="rail-list"
            variants={LIST}
            initial="hidden"
            animate="shown"
            exit="gone"
          >
            {section.pages.map((item) => (
              <motion.div key={item.path} variants={LIST_ITEM}>
                <RailLink item={item} group={section.name} />
              </motion.div>
            ))}
          </motion.div>
        )}
      </AnimatePresence>
    </nav>
  );
}

// Profile and sign out, opened from the avatar at the bottom of the sidebar.
export function AccountMenu(props: {
  name?: string;
  role?: string;
  signingOut: boolean;
  onSignOut: () => void;
}) {
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const role = props.role?.replaceAll("_", " ").toLowerCase();

  useEffect(() => {
    if (!open) return;

    const outside = (event: PointerEvent) => {
      if (!root.current?.contains(event.target as Node)) setOpen(false);
    };
    const escape = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
    };
    document.addEventListener("pointerdown", outside);
    document.addEventListener("keydown", escape);
    return () => {
      document.removeEventListener("pointerdown", outside);
      document.removeEventListener("keydown", escape);
    };
  }, [open]);

  return (
    <div className="account" ref={root}>
      <button
        type="button"
        className="rail-link account-button"
        aria-label="Account menu"
        aria-expanded={open}
        data-label={props.name}
        onClick={() => setOpen((previous) => !previous)}
      >
        <span className="user-avatar">
          <ProfilePicture />
        </span>
        <span className="rail-text">{props.name}</span>
      </button>
      <AnimatePresence>
        {open && (
        <motion.div className="account-popover" {...FADE}>
          <p>
            <ProfilePicture size={36} />
            <span>
              <strong>{props.name}</strong>
              <small>{role}</small>
            </span>
          </p>
          <Link to="/app/profile" onClick={() => setOpen(false)}>
            <Icon path={UI_ICONS.profile} />
            My profile
          </Link>
          <button type="button" disabled={props.signingOut} onClick={props.onSignOut}>
            <Icon path={UI_ICONS.signOut} />
            Sign out
          </button>
        </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
